use crate::dsp::{TapeDspSettings, TapeProcessor};
use crate::native_decoder::codec_registry;
use hound::{SampleFormat, WavSpec, WavWriter};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use thiserror::Error;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DecodeSummary {
    pub output_path: String,
    pub sample_rate: u32,
    pub channels: u16,
    pub frames: u64,
    pub pcm_format: String,
}

#[derive(Debug, Error)]
pub enum MediaDecodeError {
    #[error("could not read source audio: {0}")]
    SourceIo(#[from] std::io::Error),
    #[error("unsupported audio container: {0}")]
    Probe(String),
    #[error("the file contains no decodable audio track")]
    NoAudioTrack,
    #[error("unsupported audio codec: {0}")]
    UnsupportedCodec(String),
    #[error("audio decode failed: {0}")]
    Decode(String),
    #[error("decoded audio changed its channel layout or sample rate")]
    FormatChanged,
    #[error("decoded audio has too many channels for a WAVE stream")]
    TooManyChannels,
    #[error("could not write decoded cache: {0}")]
    Wav(#[from] hound::Error),
}

fn temporary_path(destination: &Path) -> PathBuf {
    let mut file_name = destination
        .file_name()
        .map(|name| name.to_os_string())
        .unwrap_or_else(|| "decoded.wav".into());
    file_name.push(".part");
    destination.with_file_name(file_name)
}

pub fn decode_to_float_wav(
    source: &Path,
    destination: &Path,
) -> Result<DecodeSummary, MediaDecodeError> {
    decode_to_float_wav_inner(source, destination, None)
}

pub fn decode_to_tape_wav(
    source: &Path,
    destination: &Path,
    settings: TapeDspSettings,
) -> Result<DecodeSummary, MediaDecodeError> {
    decode_to_float_wav_inner(source, destination, Some(settings))
}

fn decode_to_float_wav_inner(
    source: &Path,
    destination: &Path,
    dsp: Option<TapeDspSettings>,
) -> Result<DecodeSummary, MediaDecodeError> {
    let source_file = File::open(source)?;
    let stream = MediaSourceStream::new(Box::new(source_file), Default::default());
    let mut hint = Hint::new();
    if let Some(extension) = source.extension().and_then(|value| value.to_str()) {
        hint.with_extension(extension);
    }

    let mut format = symphonia::default::get_probe()
        .probe(
            &hint,
            stream,
            FormatOptions::default(),
            MetadataOptions::default(),
        )
        .map_err(|error| MediaDecodeError::Probe(error.to_string()))?;
    let track = format
        .default_track(TrackType::Audio)
        .ok_or(MediaDecodeError::NoAudioTrack)?;
    let codec_parameters = track
        .codec_params
        .as_ref()
        .and_then(|parameters| parameters.audio())
        .ok_or(MediaDecodeError::NoAudioTrack)?;
    let mut decoder = codec_registry()
        .make_audio_decoder(codec_parameters, &AudioDecoderOptions::default())
        .map_err(|error| MediaDecodeError::UnsupportedCodec(error.to_string()))?;
    let track_id = track.id;

    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent)?;
    }
    let temp_path = temporary_path(destination);
    let _ = fs::remove_file(&temp_path);
    let mut writer: Option<WavWriter<BufWriter<File>>> = None;
    let mut output_spec: Option<(u32, u16)> = None;
    let mut frames = 0_u64;
    let mut samples = Vec::<f32>::new();
    let mut processor: Option<TapeProcessor> = None;

    loop {
        let packet = match format.next_packet() {
            Ok(Some(packet)) => packet,
            Ok(None) => break,
            Err(SymphoniaError::ResetRequired) => {
                return Err(MediaDecodeError::Decode(
                    "stream changed format during playback".to_owned(),
                ));
            }
            Err(error) => return Err(MediaDecodeError::Decode(error.to_string())),
        };
        if packet.track_id != track_id {
            continue;
        }

        let decoded = match decoder.decode(&packet) {
            Ok(decoded) => decoded,
            Err(SymphoniaError::IoError(_)) | Err(SymphoniaError::DecodeError(_)) => continue,
            Err(error) => return Err(MediaDecodeError::Decode(error.to_string())),
        };
        let sample_rate = decoded.spec().rate();
        let channel_count = decoded.spec().channels().count();
        let channels =
            u16::try_from(channel_count).map_err(|_| MediaDecodeError::TooManyChannels)?;
        if channels == 0 {
            continue;
        }
        if let Some(existing) = output_spec {
            if existing != (sample_rate, channels) {
                return Err(MediaDecodeError::FormatChanged);
            }
        } else {
            output_spec = Some((sample_rate, channels));
            writer = Some(WavWriter::create(
                &temp_path,
                WavSpec {
                    channels,
                    sample_rate,
                    bits_per_sample: 32,
                    sample_format: SampleFormat::Float,
                },
            )?);
            if let Some(settings) = dsp {
                processor = Some(TapeProcessor::new(settings, sample_rate, channel_count));
            }
        }

        samples.resize(decoded.samples_interleaved(), 0.0);
        decoded.copy_to_slice_interleaved(&mut samples);
        if let Some(processor) = processor.as_mut() {
            processor.process_interleaved(&mut samples);
        }
        let output = writer
            .as_mut()
            .expect("writer is initialized with the first packet");
        for sample in samples.iter().copied() {
            output.write_sample(sample)?;
        }
        frames += (samples.len() / channel_count) as u64;
    }

    let (sample_rate, channels) = output_spec.ok_or(MediaDecodeError::NoAudioTrack)?;
    writer
        .take()
        .expect("decoded output has a writer")
        .finalize()?;
    if destination.exists() {
        fs::remove_file(destination)?;
    }
    fs::rename(&temp_path, destination)?;

    Ok(DecodeSummary {
        output_path: destination.to_string_lossy().into_owned(),
        sample_rate,
        channels,
        frames,
        pcm_format: "f32le".to_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn decodes_high_resolution_pcm_without_touching_the_source() {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be valid")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!("tape-decode-{nonce}"));
        fs::create_dir_all(&directory).expect("test directory should be created");
        let source = directory.join("source-24bit.wav");
        let destination = directory.join("decoded-float.wav");
        let spec = WavSpec {
            channels: 2,
            sample_rate: 96_000,
            bits_per_sample: 24,
            sample_format: SampleFormat::Int,
        };
        let mut input = WavWriter::create(&source, spec).expect("source should be created");
        for frame in 0..960_u32 {
            let sample = (((frame as f32 / 24.0).sin()) * 4_000_000.0) as i32;
            input.write_sample(sample).unwrap();
            input.write_sample(-sample).unwrap();
        }
        input.finalize().unwrap();
        let before = fs::read(&source).unwrap();

        let summary = decode_to_float_wav(&source, &destination).expect("decode should succeed");

        assert_eq!(summary.sample_rate, 96_000);
        assert_eq!(summary.channels, 2);
        assert_eq!(summary.frames, 960);
        assert_eq!(summary.pcm_format, "f32le");
        assert_eq!(fs::read(&source).unwrap(), before);
        let decoded = hound::WavReader::open(&destination).unwrap();
        assert_eq!(decoded.spec().sample_format, SampleFormat::Float);
        assert_eq!(decoded.spec().bits_per_sample, 32);
        fs::remove_dir_all(directory).unwrap();
    }
}

use rodio::{ChannelCount, SampleRate, Source, source::SeekError};
use std::fs::File;
use std::path::Path;
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use symphonia::core::codecs::audio::{AudioDecoder, AudioDecoderOptions};
use symphonia::core::codecs::registry::CodecRegistry;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, FormatReader, SeekMode, SeekTo, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::units::{Time, TimeBase, Timestamp};
use symphonia_adapter_libopus::OpusDecoder;

pub fn codec_registry() -> &'static CodecRegistry {
    static REGISTRY: OnceLock<CodecRegistry> = OnceLock::new();
    REGISTRY.get_or_init(|| {
        let mut registry = CodecRegistry::new();
        symphonia::default::register_enabled_codecs(&mut registry);
        registry.register_audio_decoder::<OpusDecoder>();
        registry
    })
}

pub struct NativeDecoderSource {
    decoder: Box<dyn AudioDecoder>,
    format: Box<dyn FormatReader>,
    track_id: u32,
    time_base: Option<TimeBase>,
    samples: Vec<f32>,
    offset: usize,
    channels: u16,
    sample_rate: u32,
    total_duration: Duration,
    ended: bool,
}

impl NativeDecoderSource {
    pub fn open(path: &Path, expected_duration: Duration) -> Result<Self, String> {
        let file = File::open(path).map_err(|error| error.to_string())?;
        let stream = MediaSourceStream::new(Box::new(file), Default::default());
        let mut hint = Hint::new();
        if let Some(extension) = path.extension().and_then(|value| value.to_str()) {
            hint.with_extension(extension);
        }
        let format = symphonia::default::get_probe()
            .probe(&hint, stream, FormatOptions::default(), MetadataOptions::default())
            .map_err(|error| error.to_string())?;
        let track = format
            .default_track(TrackType::Audio)
            .ok_or_else(|| "The file has no audio track.".to_owned())?;
        let track_id = track.id;
        let time_base = track.time_base;
        let parameters = track
            .codec_params
            .as_ref()
            .and_then(|parameters| parameters.audio())
            .cloned()
            .ok_or_else(|| "The audio track has no codec parameters.".to_owned())?;
        let decoder = codec_registry()
            .make_audio_decoder(&parameters, &AudioDecoderOptions::default())
            .map_err(|error| error.to_string())?;
        let mut source = Self {
            decoder,
            format,
            track_id,
            time_base,
            samples: Vec::new(),
            offset: 0,
            channels: parameters.channels.map_or(2, |channels| channels.count() as u16),
            sample_rate: parameters.sample_rate.unwrap_or(48_000),
            total_duration: expected_duration,
            ended: false,
        };
        if !source.decode_next_buffer()? {
            return Err("The audio track contained no decodable samples.".to_owned());
        }
        Ok(source)
    }

    fn decode_next_buffer(&mut self) -> Result<bool, String> {
        loop {
            let packet = match self.format.next_packet() {
                Ok(Some(packet)) => packet,
                Ok(None) => {
                    self.ended = true;
                    self.samples.clear();
                    self.offset = 0;
                    return Ok(false);
                }
                Err(SymphoniaError::DecodeError(_)) | Err(SymphoniaError::IoError(_)) => continue,
                Err(error) => return Err(error.to_string()),
            };
            if packet.track_id != self.track_id {
                continue;
            }
            let decoded = match self.decoder.decode(&packet) {
                Ok(decoded) => decoded,
                Err(SymphoniaError::DecodeError(_)) | Err(SymphoniaError::IoError(_)) => continue,
                Err(error) => return Err(error.to_string()),
            };
            if decoded.frames() == 0 || decoded.samples_interleaved() == 0 {
                continue;
            }
            self.sample_rate = decoded.spec().rate();
            self.channels = decoded.spec().channels().count() as u16;
            self.samples.resize(decoded.samples_interleaved(), 0.0);
            decoded.copy_to_slice_interleaved(&mut self.samples);
            self.offset = 0;
            self.ended = false;
            return Ok(true);
        }
    }
}

impl Iterator for NativeDecoderSource {
    type Item = f32;

    fn next(&mut self) -> Option<Self::Item> {
        if self.offset >= self.samples.len() && !self.decode_next_buffer().ok()? {
            return None;
        }
        let sample = *self.samples.get(self.offset)?;
        self.offset += 1;
        Some(sample)
    }
}

impl Source for NativeDecoderSource {
    fn current_span_len(&self) -> Option<usize> {
        Some(if self.ended { 0 } else { self.samples.len() })
    }

    fn channels(&self) -> ChannelCount {
        ChannelCount::new(self.channels).expect("decoded audio always has channels")
    }

    fn sample_rate(&self) -> SampleRate {
        SampleRate::new(self.sample_rate).expect("decoded audio always has a sample rate")
    }

    fn total_duration(&self) -> Option<Duration> {
        Some(self.total_duration)
    }

    fn try_seek(&mut self, position: Duration) -> Result<(), SeekError> {
        let target = position.min(self.total_duration);
        let seeked = self
            .format
            .seek(SeekMode::Accurate, SeekTo::Time { time: Time::try_from_secs_f64(target.as_secs_f64()).unwrap_or(Time::MAX), track_id: Some(self.track_id) })
            .map_err(|error| SeekError::Other(Arc::new(std::io::Error::other(error.to_string()))))?;
        self.decoder.reset();
        self.samples.clear();
        self.offset = 0;
        self.ended = false;
        if let Some(time_base) = self.time_base {
            let delta = seeked.required_ts.get().saturating_sub(seeked.actual_ts.get()).max(0);
            let frames_to_skip = time_base.calc_time(Timestamp::new(delta)).map_or(0.0, |time| time.as_secs_f64()) * f64::from(self.sample_rate);
            let samples_to_skip = (frames_to_skip.ceil() as usize) * usize::from(self.channels);
            for _ in 0..samples_to_skip {
                if self.next().is_none() { break; }
            }
        }
        Ok(())
    }
}

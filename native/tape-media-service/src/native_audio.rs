use crate::dsp::{TapeDspSettings, TapeProcessor};
use crate::native_decoder::NativeDecoderSource;
use crate::transport::{AnalysisFrame, TransportTrack};
use rodio::{
    ChannelCount, Decoder, DeviceSinkBuilder, MixerDeviceSink, Player, SampleRate, Source, cpal,
    cpal::traits::{DeviceTrait, HostTrait},
};
use rustfft::{Fft, FftPlanner, num_complex::Complex32};
use std::fs::File;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub struct AudioRuntime {
    _device_sink: MixerDeviceSink,
    player: Player,
    current_index: Arc<AtomicUsize>,
    balance_bits: Arc<AtomicU32>,
    analysis: Arc<Mutex<AnalysisFrame>>,
    device_lost: Arc<AtomicBool>,
}

impl AudioRuntime {
    pub fn open(
        queue: &[TransportTrack],
        start_index: usize,
        device_id: &str,
        volume: f32,
        balance: f32,
    ) -> Result<Self, String> {
        let host = cpal::default_host();
        let device = if device_id == "default" {
            host.default_output_device()
                .ok_or_else(|| "No system audio output is available.".to_owned())?
        } else {
            host.output_devices()
                .map_err(|error| error.to_string())?
                .find(|device| device.id().is_ok_and(|id| id.to_string() == device_id))
                .ok_or_else(|| "The selected audio output is no longer available.".to_owned())?
        };
        let device_lost = Arc::new(AtomicBool::new(false));
        let lost_signal = Arc::clone(&device_lost);
        let sink = DeviceSinkBuilder::from_device(device)
            .map_err(|error| error.to_string())?
            .with_error_callback(move |error| {
                eprintln!("native output stream error: {error}");
                lost_signal.store(true, Ordering::Release);
            })
            .open_sink_or_fallback()
            .map_err(|error| error.to_string())?;
        let player = Player::connect_new(sink.mixer());
        player.pause();
        player.set_volume(volume.clamp(0.0, 1.0).powi(2));
        let current_index = Arc::new(AtomicUsize::new(start_index));
        let balance_bits = Arc::new(AtomicU32::new(balance.clamp(-1.0, 1.0).to_bits()));
        let analysis = Arc::new(Mutex::new(AnalysisFrame::default()));

        for (index, track) in queue.iter().enumerate().skip(start_index) {
            let file = File::open(&track.source_path)
                .map_err(|error| format!("Could not open {}: {error}", track.source_path))?;
            let byte_len = file.metadata().map_err(|error| error.to_string())?.len();
            let extension = Path::new(&track.source_path)
                .extension()
                .and_then(|value| value.to_str())
                .unwrap_or_default();
            let decoder = Decoder::builder()
                .with_data(file)
                .with_byte_len(byte_len)
                .with_seekable(true)
                .with_gapless(true)
                .with_hint(extension)
                .build();
            match decoder {
                Ok(decoder) => player.append(ProcessingSource::new(
                    decoder,
                    track.dsp,
                    Arc::clone(&balance_bits),
                    Arc::clone(&analysis),
                    Arc::clone(&current_index),
                    index,
                )),
                Err(rodio_error) => {
                    let fallback = NativeDecoderSource::open(
                        Path::new(&track.source_path),
                        Duration::from_millis(track.duration_ms),
                    )
                    .map_err(|error| format!("Could not decode {}: {rodio_error}; native adapter: {error}", track.source_path))?;
                    player.append(ProcessingSource::new(
                        fallback,
                        track.dsp,
                        Arc::clone(&balance_bits),
                        Arc::clone(&analysis),
                        Arc::clone(&current_index),
                        index,
                    ));
                }
            }
        }

        Ok(Self {
            _device_sink: sink,
            player,
            current_index,
            balance_bits,
            analysis,
            device_lost,
        })
    }

    pub fn play(&self) {
        self.player.play();
    }
    pub fn pause(&self) {
        self.player.pause();
    }
    pub fn set_volume(&self, volume: f32) {
        self.player.set_volume(volume.clamp(0.0, 1.0).powi(2));
    }
    pub fn set_balance(&self, balance: f32) {
        self.balance_bits
            .store(balance.clamp(-1.0, 1.0).to_bits(), Ordering::Release);
    }
    pub fn seek(&self, position: Duration) -> Result<(), String> {
        self.player
            .try_seek(position)
            .map_err(|error| error.to_string())
    }
    pub fn position(&self) -> Duration {
        self.player.get_pos()
    }
    pub fn current_index(&self) -> usize {
        self.current_index.load(Ordering::Acquire)
    }
    pub fn is_empty(&self) -> bool {
        self.player.empty()
    }
    pub fn device_lost(&self) -> bool {
        self.device_lost.load(Ordering::Acquire)
    }
    pub fn analysis(&self) -> AnalysisFrame {
        self.analysis
            .lock()
            .map_or_else(|_| AnalysisFrame::default(), |frame| frame.clone())
    }
}

struct ProcessingSource<S: Source> {
    inner: S,
    settings: Option<TapeDspSettings>,
    processor: Option<TapeProcessor>,
    channels: usize,
    sample_rate: u32,
    frame: Vec<f32>,
    frame_offset: usize,
    balance_bits: Arc<AtomicU32>,
    published_analysis: Arc<Mutex<AnalysisFrame>>,
    collector: AnalysisCollector,
    current_index: Arc<AtomicUsize>,
    track_index: usize,
    ended: bool,
}

impl<S: Source> ProcessingSource<S> {
    fn new(
        inner: S,
        settings: Option<TapeDspSettings>,
        balance_bits: Arc<AtomicU32>,
        published_analysis: Arc<Mutex<AnalysisFrame>>,
        current_index: Arc<AtomicUsize>,
        track_index: usize,
    ) -> Self {
        let channels = usize::from(inner.channels().get());
        let sample_rate = inner.sample_rate().get();
        Self {
            inner,
            settings,
            processor: settings.map(|settings| TapeProcessor::new(settings, sample_rate, channels)),
            channels,
            sample_rate,
            frame: Vec::with_capacity(channels),
            frame_offset: 0,
            balance_bits,
            published_analysis,
            collector: AnalysisCollector::new(sample_rate),
            current_index,
            track_index,
            ended: false,
        }
    }

    fn prepare_frame(&mut self) -> bool {
        self.frame.clear();
        for _ in 0..self.channels {
            let Some(sample) = self.inner.next() else {
                break;
            };
            self.frame.push(sample);
        }
        if self.frame.is_empty() {
            if !self.ended {
                self.ended = true;
                self.current_index
                    .store(self.track_index + 1, Ordering::Release);
                if let Ok(mut analysis) = self.published_analysis.lock() {
                    *analysis = AnalysisFrame::default();
                }
            }
            return false;
        }
        while self.frame.len() < self.channels {
            self.frame.push(0.0);
        }
        if let Some(processor) = self.processor.as_mut() {
            processor.process_interleaved(&mut self.frame);
        }
        if self.channels >= 2 {
            let balance =
                f32::from_bits(self.balance_bits.load(Ordering::Acquire)).clamp(-1.0, 1.0);
            let left_gain = if balance > 0.0 { 1.0 - balance } else { 1.0 };
            let right_gain = if balance < 0.0 { 1.0 + balance } else { 1.0 };
            self.frame[0] *= left_gain;
            self.frame[1] *= right_gain;
        }
        self.collector.push(&self.frame, &self.published_analysis);
        self.frame_offset = 0;
        true
    }
}

impl<S: Source> Iterator for ProcessingSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<Self::Item> {
        if self.frame_offset >= self.frame.len() && !self.prepare_frame() {
            return None;
        }
        let sample = self.frame.get(self.frame_offset).copied();
        self.frame_offset += 1;
        sample
    }

    fn size_hint(&self) -> (usize, Option<usize>) {
        let (lower, upper) = self.inner.size_hint();
        let buffered = self.frame.len().saturating_sub(self.frame_offset);
        (
            lower.saturating_add(buffered),
            upper.map(|value| value.saturating_add(buffered)),
        )
    }
}

impl<S: Source> Source for ProcessingSource<S> {
    fn current_span_len(&self) -> Option<usize> {
        let buffered = self.frame.len().saturating_sub(self.frame_offset);
        self.inner
            .current_span_len()
            .map(|value| value.saturating_add(buffered))
    }
    fn channels(&self) -> ChannelCount {
        self.inner.channels()
    }
    fn sample_rate(&self) -> SampleRate {
        self.inner.sample_rate()
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
    fn try_seek(&mut self, position: Duration) -> Result<(), rodio::source::SeekError> {
        self.inner.try_seek(position)?;
        self.processor = self
            .settings
            .map(|settings| TapeProcessor::new(settings, self.sample_rate, self.channels));
        self.frame.clear();
        self.frame_offset = 0;
        self.ended = false;
        self.collector = AnalysisCollector::new(self.sample_rate);
        if let Ok(mut analysis) = self.published_analysis.lock() {
            *analysis = AnalysisFrame::default();
        }
        Ok(())
    }
}

struct AnalysisCollector {
    waveform: Vec<f32>,
    left_waveform: Vec<f32>,
    right_waveform: Vec<f32>,
    cursor: usize,
    frames: usize,
    left_square: f32,
    right_square: f32,
    left_peak: f32,
    right_peak: f32,
    correlation: f32,
    fft: Arc<dyn Fft<f32>>,
    fft_buffer: Vec<Complex32>,
    sample_rate: u32,
}

impl AnalysisCollector {
    // Match the 4096-frame window used by mature player oscilloscopes. At 44.1 kHz this
    // displays roughly 93 ms, which preserves musical events without making the trace
    // look like a highly magnified laboratory capture.
    const FFT_SIZE: usize = 4096;
    const PUBLISH_INTERVAL: usize = 1024;

    fn new(sample_rate: u32) -> Self {
        let mut planner = FftPlanner::new();
        Self {
            waveform: vec![0.0; Self::FFT_SIZE],
            left_waveform: vec![0.0; Self::FFT_SIZE],
            right_waveform: vec![0.0; Self::FFT_SIZE],
            cursor: 0,
            frames: 0,
            left_square: 0.0,
            right_square: 0.0,
            left_peak: 0.0,
            right_peak: 0.0,
            correlation: 0.0,
            fft: planner.plan_fft_forward(Self::FFT_SIZE),
            fft_buffer: vec![Complex32::new(0.0, 0.0); Self::FFT_SIZE],
            sample_rate,
        }
    }

    fn push(&mut self, frame: &[f32], published: &Arc<Mutex<AnalysisFrame>>) {
        let left = frame.first().copied().unwrap_or(0.0);
        let right = frame.get(1).copied().unwrap_or(left);
        self.waveform[self.cursor] = (left + right) * 0.5;
        self.left_waveform[self.cursor] = left;
        self.right_waveform[self.cursor] = right;
        self.cursor = (self.cursor + 1) % self.waveform.len();
        self.frames += 1;
        self.left_square += left * left;
        self.right_square += right * right;
        self.left_peak = self.left_peak.max(left.abs());
        self.right_peak = self.right_peak.max(right.abs());
        self.correlation += left * right;
        if self.frames < Self::PUBLISH_INTERVAL {
            return;
        }

        let ordered: Vec<f32> = (0..self.waveform.len())
            .map(|offset| self.waveform[(self.cursor + offset) % self.waveform.len()])
            .collect();
        let ordered_left: Vec<f32> = (0..self.left_waveform.len())
            .map(|offset| self.left_waveform[(self.cursor + offset) % self.left_waveform.len()])
            .collect();
        let ordered_right: Vec<f32> = (0..self.right_waveform.len())
            .map(|offset| self.right_waveform[(self.cursor + offset) % self.right_waveform.len()])
            .collect();
        let window_denominator = (ordered.len() - 1) as f32;
        for (index, (target, sample)) in self
            .fft_buffer
            .iter_mut()
            .zip(ordered.iter().copied())
            .enumerate()
        {
            let hann = 0.5
                * (1.0
                    - (2.0 * std::f32::consts::PI * index as f32 / window_denominator).cos());
            target.re = sample * hann;
            target.im = 0.0;
        }
        self.fft.process(&mut self.fft_buffer);
        let nyquist = self.sample_rate as f32 * 0.5;
        let maximum_frequency = nyquist.min(20_000.0);
        let minimum_frequency = 30.0_f32.min(maximum_frequency);
        let spectrum = (0..96)
            .map(|bin| {
                let band_start = bin as f32 / 96.0;
                let band_end = (bin + 1) as f32 / 96.0;
                let start_frequency = minimum_frequency
                    * (maximum_frequency / minimum_frequency).powf(band_start);
                let end_frequency = minimum_frequency
                    * (maximum_frequency / minimum_frequency).powf(band_end);
                let start_bin = ((start_frequency / self.sample_rate as f32)
                    * Self::FFT_SIZE as f32)
                    .floor()
                    .max(1.0) as usize;
                let end_bin = ((end_frequency / self.sample_rate as f32)
                    * Self::FFT_SIZE as f32)
                    .ceil()
                    .max((start_bin + 1) as f32) as usize;
                let end_bin = end_bin.min(Self::FFT_SIZE / 2);
                let peak = self.fft_buffer[start_bin..end_bin]
                    .iter()
                    .map(|value| value.norm() * 4.0 / Self::FFT_SIZE as f32)
                    .fold(0.0_f32, f32::max);
                let decibels = 20.0 * peak.max(0.000_001).log10();
                ((decibels + 72.0) / 72.0).clamp(0.0, 1.0)
            })
            .collect();
        let frame_count = self.frames as f32;
        let left_rms = (self.left_square / frame_count).sqrt();
        let right_rms = (self.right_square / frame_count).sqrt();
        let phase_denominator = (self.left_square * self.right_square).sqrt().max(1e-9);
        let update = AnalysisFrame {
            waveform: ordered,
            left_waveform: ordered_left,
            right_waveform: ordered_right,
            spectrum,
            left_rms,
            right_rms,
            left_peak: self.left_peak,
            right_peak: self.right_peak,
            stereo_phase: (self.correlation / phase_denominator).clamp(-1.0, 1.0),
        };
        if let Ok(mut analysis) = published.lock() {
            *analysis = update;
        }
        self.frames = 0;
        self.left_square = 0.0;
        self.right_square = 0.0;
        self.left_peak = 0.0;
        self.right_peak = 0.0;
        self.correlation = 0.0;
    }
}

#[cfg(test)]
mod analysis_tests {
    use super::*;

    #[test]
    fn spectrum_places_a_tone_in_its_log_frequency_band() {
        let sample_rate = 48_000;
        let published = Arc::new(Mutex::new(AnalysisFrame::default()));
        let mut collector = AnalysisCollector::new(sample_rate);
        for frame in 0..AnalysisCollector::FFT_SIZE {
            let sample = (2.0 * std::f32::consts::PI * 1_000.0 * frame as f32
                / sample_rate as f32)
                .sin()
                * 0.5;
            collector.push(&[sample, sample], &published);
        }
        let analysis = published.lock().expect("analysis frame").clone();
        let peak_band = analysis
            .spectrum
            .iter()
            .enumerate()
            .max_by(|left, right| left.1.total_cmp(right.1))
            .map(|(index, _)| index)
            .expect("spectrum peak");

        assert_eq!(analysis.waveform.len(), AnalysisCollector::FFT_SIZE);
        assert!((48..=56).contains(&peak_band), "1 kHz peaked in band {peak_band}");
        assert!(analysis.spectrum[peak_band] > 0.75);
    }
}

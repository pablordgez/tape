use crate::dsp::TapeDspSettings;
use crate::native_audio::AudioRuntime;
use rodio::cpal::traits::{DeviceTrait, HostTrait};
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};
use thiserror::Error;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TransportTrack {
    pub id: String,
    pub source_path: String,
    pub duration_ms: u64,
    pub dsp: Option<TapeDspSettings>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OutputDevice {
    pub id: String,
    pub label: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum TransportPhase {
    Empty,
    Ready,
    Playing,
    Paused,
    Stopped,
    Ended,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisFrame {
    pub waveform: Vec<f32>,
    pub left_waveform: Vec<f32>,
    pub right_waveform: Vec<f32>,
    pub spectrum: Vec<f32>,
    pub left_rms: f32,
    pub right_rms: f32,
    pub left_peak: f32,
    pub right_peak: f32,
    pub stereo_phase: f32,
}

impl Default for AnalysisFrame {
    fn default() -> Self {
        Self {
            waveform: vec![0.0; 256],
            left_waveform: vec![0.0; 256],
            right_waveform: vec![0.0; 256],
            spectrum: vec![0.0; 96],
            left_rms: 0.0,
            right_rms: 0.0,
            left_peak: 0.0,
            right_peak: 0.0,
            stereo_phase: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TransportStatus {
    pub phase: TransportPhase,
    pub current_track_id: Option<String>,
    pub current_index: usize,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub queue_ended_sequence: u64,
    pub output_device_id: String,
    pub volume: f32,
    pub balance: f32,
    pub analysis: AnalysisFrame,
}

#[derive(Debug, Error)]
pub enum TransportError {
    #[error("the transport queue cannot be empty")]
    EmptyQueue,
    #[error("the requested queue index is outside the transport queue")]
    InvalidIndex,
    #[error("track identifiers and source paths must be non-empty")]
    InvalidTrack,
    #[error("there is no configured transport queue")]
    NotConfigured,
    #[error("audio output enumeration failed: {0}")]
    DeviceEnumeration(String),
    #[error("the selected audio output is no longer available")]
    DeviceUnavailable,
    #[error("native audio transport failed: {0}")]
    Audio(String),
}

pub struct TransportService {
    queue: Vec<TransportTrack>,
    phase: TransportPhase,
    current_index: usize,
    position_ms: u64,
    started_at: Option<Instant>,
    queue_ended_sequence: u64,
    output_device_id: String,
    volume: f32,
    balance: f32,
    analysis: AnalysisFrame,
    audio_enabled: bool,
    audio: Option<AudioRuntime>,
}

impl Default for TransportService {
    fn default() -> Self {
        Self {
            queue: Vec::new(),
            phase: TransportPhase::Empty,
            current_index: 0,
            position_ms: 0,
            started_at: None,
            queue_ended_sequence: 0,
            output_device_id: "default".to_owned(),
            volume: 1.0,
            balance: 0.0,
            analysis: AnalysisFrame::default(),
            audio_enabled: false,
            audio: None,
        }
    }
}

impl TransportService {
    pub fn with_native_audio() -> Self {
        Self {
            audio_enabled: true,
            ..Self::default()
        }
    }

    pub fn configure(
        &mut self,
        tracks: Vec<TransportTrack>,
        start_index: usize,
    ) -> Result<TransportStatus, TransportError> {
        if tracks.is_empty() {
            return Err(TransportError::EmptyQueue);
        }
        if start_index >= tracks.len() {
            return Err(TransportError::InvalidIndex);
        }
        if tracks
            .iter()
            .any(|track| track.id.is_empty() || track.source_path.is_empty())
        {
            return Err(TransportError::InvalidTrack);
        }
        self.queue = tracks;
        self.current_index = start_index;
        self.position_ms = 0;
        self.started_at = None;
        self.phase = TransportPhase::Ready;
        self.analysis = AnalysisFrame::default();
        self.rebuild_audio(start_index, 0, false)?;
        Ok(self.status())
    }

    pub fn play(&mut self) -> Result<TransportStatus, TransportError> {
        self.require_queue()?;
        if self.phase == TransportPhase::Ended {
            self.position_ms = 0;
            self.current_index = 0;
            self.rebuild_audio(0, 0, true)?;
        }
        self.started_at = Some(Instant::now() - Duration::from_millis(self.position_ms));
        self.phase = TransportPhase::Playing;
        if let Some(audio) = self.audio.as_ref() {
            audio.play();
        }
        Ok(self.status())
    }

    pub fn pause(&mut self) -> Result<TransportStatus, TransportError> {
        self.require_queue()?;
        self.refresh_clock();
        self.started_at = None;
        if let Some(audio) = self.audio.as_ref() {
            audio.pause();
        }
        if self.phase != TransportPhase::Ended {
            self.phase = TransportPhase::Paused;
        }
        Ok(self.status())
    }

    pub fn stop(&mut self) -> Result<TransportStatus, TransportError> {
        self.require_queue()?;
        self.started_at = None;
        self.position_ms = 0;
        self.phase = TransportPhase::Stopped;
        self.analysis = AnalysisFrame::default();
        if let Some(audio) = self.audio.as_ref() {
            audio.pause();
            audio.seek(Duration::ZERO).map_err(TransportError::Audio)?;
        }
        Ok(self.status())
    }

    pub fn seek(&mut self, position_ms: u64) -> Result<TransportStatus, TransportError> {
        self.require_queue()?;
        self.position_ms = position_ms.min(self.current_duration());
        if let Some(audio) = self.audio.as_ref() {
            audio
                .seek(Duration::from_millis(self.position_ms))
                .map_err(TransportError::Audio)?;
        }
        if self.phase == TransportPhase::Playing {
            self.started_at = Some(Instant::now() - Duration::from_millis(self.position_ms));
        }
        Ok(self.status())
    }

    pub fn select_track(&mut self, index: usize) -> Result<TransportStatus, TransportError> {
        self.require_queue()?;
        if index >= self.queue.len() {
            return Err(TransportError::InvalidIndex);
        }
        let playing = self.phase == TransportPhase::Playing;
        self.current_index = index;
        self.position_ms = 0;
        self.phase = if playing {
            TransportPhase::Playing
        } else {
            TransportPhase::Ready
        };
        self.started_at = playing.then(Instant::now);
        self.rebuild_audio(index, 0, playing)?;
        Ok(self.status())
    }

    pub fn set_gain(&mut self, volume: f32, balance: f32) -> TransportStatus {
        self.volume = volume.clamp(0.0, 1.0);
        self.balance = balance.clamp(-1.0, 1.0);
        if let Some(audio) = self.audio.as_ref() {
            audio.set_volume(self.volume);
            audio.set_balance(self.balance);
        }
        self.status()
    }

    pub fn list_output_devices(&self) -> Result<Vec<OutputDevice>, TransportError> {
        let host = rodio::cpal::default_host();
        let default_id = host
            .default_output_device()
            .and_then(|device| device.id().ok())
            .map(|id| id.to_string());
        let mut devices = vec![OutputDevice {
            id: "default".to_owned(),
            label: "System default".to_owned(),
            is_default: true,
        }];
        let outputs = host
            .output_devices()
            .map_err(|error| TransportError::DeviceEnumeration(error.to_string()))?;
        for device in outputs {
            let Ok(id) = device.id() else { continue };
            let id = id.to_string();
            let label = device
                .description()
                .map(|description| description.name().to_owned())
                .unwrap_or_else(|_| "Audio output".to_owned());
            devices.push(OutputDevice {
                is_default: default_id.as_deref() == Some(id.as_str()),
                id,
                label,
            });
        }
        Ok(devices)
    }

    pub fn select_output_device(
        &mut self,
        device_id: String,
    ) -> Result<TransportStatus, TransportError> {
        if device_id != "default"
            && !self
                .list_output_devices()?
                .iter()
                .any(|device| device.id == device_id)
        {
            return Err(TransportError::DeviceUnavailable);
        }
        let previous_device = self.output_device_id.clone();
        let playing = self.phase == TransportPhase::Playing;
        let position = self.position_ms;
        self.output_device_id = device_id;
        if let Err(error) = self.rebuild_audio(self.current_index, position, playing) {
            self.output_device_id = previous_device;
            let _ = self.rebuild_audio(self.current_index, position, playing);
            return Err(error);
        }
        Ok(self.status())
    }

    pub fn status(&mut self) -> TransportStatus {
        if self.audio_enabled {
            let device_lost = self.audio.as_ref().is_some_and(AudioRuntime::device_lost);
            if device_lost && !self.queue.is_empty() {
                let playing = self.phase == TransportPhase::Playing;
                let index = self.current_index;
                let position = self.position_ms;
                self.output_device_id = "default".to_owned();
                if self.rebuild_audio(index, position, playing).is_err() {
                    self.phase = TransportPhase::Stopped;
                }
            }
            if let Some(audio) = self.audio.as_ref() {
                self.current_index = audio
                    .current_index()
                    .min(self.queue.len().saturating_sub(1));
                self.position_ms = audio.position().as_millis().min(u128::from(u64::MAX)) as u64;
                self.analysis = audio.analysis();
                if self.phase == TransportPhase::Playing && audio.is_empty() {
                    self.position_ms = self.current_duration();
                    self.phase = TransportPhase::Ended;
                    self.queue_ended_sequence = self.queue_ended_sequence.wrapping_add(1);
                    self.analysis = AnalysisFrame::default();
                }
            }
        } else {
            self.refresh_clock();
        }
        TransportStatus {
            phase: self.phase,
            current_track_id: self
                .queue
                .get(self.current_index)
                .map(|track| track.id.clone()),
            current_index: self.current_index,
            position_ms: self.position_ms,
            duration_ms: self.current_duration(),
            queue_ended_sequence: self.queue_ended_sequence,
            output_device_id: self.output_device_id.clone(),
            volume: self.volume,
            balance: self.balance,
            analysis: self.analysis.clone(),
        }
    }

    fn require_queue(&self) -> Result<(), TransportError> {
        if self.queue.is_empty() {
            Err(TransportError::NotConfigured)
        } else {
            Ok(())
        }
    }

    fn current_duration(&self) -> u64 {
        self.queue
            .get(self.current_index)
            .map_or(0, |track| track.duration_ms)
    }

    fn refresh_clock(&mut self) {
        if self.phase != TransportPhase::Playing {
            return;
        }
        let Some(started_at) = self.started_at else {
            return;
        };
        self.position_ms = started_at.elapsed().as_millis().min(u128::from(u64::MAX)) as u64;
        while self.position_ms >= self.current_duration() && self.current_duration() > 0 {
            self.position_ms -= self.current_duration();
            if self.current_index + 1 < self.queue.len() {
                self.current_index += 1;
                self.started_at = Some(Instant::now() - Duration::from_millis(self.position_ms));
            } else {
                self.position_ms = self.current_duration();
                self.phase = TransportPhase::Ended;
                self.started_at = None;
                self.queue_ended_sequence = self.queue_ended_sequence.wrapping_add(1);
                self.analysis = AnalysisFrame::default();
                break;
            }
        }
    }

    fn rebuild_audio(
        &mut self,
        start_index: usize,
        position_ms: u64,
        playing: bool,
    ) -> Result<(), TransportError> {
        if !self.audio_enabled || self.queue.is_empty() {
            return Ok(());
        }
        let runtime = AudioRuntime::open(
            &self.queue,
            start_index,
            &self.output_device_id,
            if position_ms > 0 { 0.0 } else { self.volume },
            self.balance,
        )
        .map_err(TransportError::Audio)?;
        if position_ms > 0 {
            runtime.play();
            for _ in 0..50 {
                if runtime.position() > Duration::ZERO {
                    break;
                }
                std::thread::sleep(Duration::from_millis(1));
            }
            runtime
                .seek(Duration::from_millis(position_ms))
                .map_err(TransportError::Audio)?;
            runtime.set_volume(self.volume);
        }
        if playing {
            runtime.play();
        } else {
            runtime.pause();
        }
        self.audio = Some(runtime);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tracks() -> Vec<TransportTrack> {
        vec![
            TransportTrack {
                id: "one".into(),
                source_path: "one.wav".into(),
                duration_ms: 40,
                dsp: None,
            },
            TransportTrack {
                id: "two".into(),
                source_path: "two.wav".into(),
                duration_ms: 40,
                dsp: None,
            },
        ]
    }

    #[test]
    fn authoritative_clock_crosses_tracks_and_reports_queue_end() {
        let mut service = TransportService::default();
        service.configure(tracks(), 0).unwrap();
        service.play().unwrap();
        service.started_at = Some(Instant::now() - Duration::from_millis(50));
        let status = service.status();
        assert_eq!(status.current_track_id.as_deref(), Some("two"));
        assert!((9..=11).contains(&status.position_ms));
        service.started_at = Some(Instant::now() - Duration::from_millis(90));
        let status = service.status();
        assert_eq!(status.phase, TransportPhase::Ended);
        assert_eq!(status.queue_ended_sequence, 1);
        let restarted = service.play().unwrap();
        assert_eq!(restarted.phase, TransportPhase::Playing);
        assert_eq!(restarted.current_track_id.as_deref(), Some("one"));
    }

    #[test]
    fn gain_seek_and_track_selection_are_clamped_and_deterministic() {
        let mut service = TransportService::default();
        service.configure(tracks(), 0).unwrap();
        assert_eq!(service.set_gain(3.0, -4.0).volume, 1.0);
        assert_eq!(service.status().balance, -1.0);
        assert_eq!(service.seek(999).unwrap().position_ms, 40);
        assert_eq!(
            service.select_track(1).unwrap().current_track_id.as_deref(),
            Some("two")
        );
    }
}

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum TapeType {
    TypeI,
    TypeIi,
    TypeIv,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TapeDspSettings {
    pub tape_type: TapeType,
    pub saturation: f32,
    pub hiss: f32,
    pub wow_flutter: f32,
    pub head_character: f32,
    pub stereo_imperfection: f32,
}

impl TapeDspSettings {
    pub fn clamped(self) -> Self {
        Self {
            tape_type: self.tape_type,
            saturation: self.saturation.clamp(0.0, 1.0),
            hiss: self.hiss.clamp(0.0, 1.0),
            wow_flutter: self.wow_flutter.clamp(0.0, 1.0),
            head_character: self.head_character.clamp(0.0, 1.0),
            stereo_imperfection: self.stereo_imperfection.clamp(0.0, 1.0),
        }
    }
}

pub struct TapeProcessor {
    settings: TapeDspSettings,
    sample_rate: f32,
    channels: usize,
    frame: u64,
    delay: Vec<Vec<f32>>,
    delay_index: usize,
    low_state: Vec<f32>,
    noise_state: u32,
}

impl TapeProcessor {
    pub fn new(settings: TapeDspSettings, sample_rate: u32, channels: usize) -> Self {
        let delay_frames = ((sample_rate as f32 * 0.008).ceil() as usize).max(2);
        Self {
            settings: settings.clamped(),
            sample_rate: sample_rate as f32,
            channels,
            frame: 0,
            delay: (0..channels).map(|_| vec![0.0; delay_frames]).collect(),
            delay_index: 0,
            low_state: vec![0.0; channels],
            noise_state: 0x6d2b_79f5,
        }
    }

    fn noise(&mut self) -> f32 {
        self.noise_state = self
            .noise_state
            .wrapping_mul(1_664_525)
            .wrapping_add(1_013_904_223);
        ((self.noise_state >> 8) as f32 / 8_388_608.0) - 1.0
    }

    pub fn process_interleaved(&mut self, samples: &mut [f32]) {
        if self.channels == 0 {
            return;
        }
        let settings = self.settings;
        let cutoff = match settings.tape_type {
            TapeType::TypeI => 12_500.0_f32,
            TapeType::TypeIi => 17_000.0_f32,
            TapeType::TypeIv => 20_500.0_f32,
        }
        .min(self.sample_rate * 0.47);
        let alpha = 1.0 - (-2.0 * std::f32::consts::PI * cutoff / self.sample_rate).exp();
        let drive = 1.0 + settings.saturation * 5.5;
        let drive_norm = drive.tanh().max(0.001);
        let hiss_gain = settings.hiss
            * match settings.tape_type {
                TapeType::TypeI => 0.010,
                TapeType::TypeIi => 0.006,
                TapeType::TypeIv => 0.0035,
            };

        for frame_samples in samples.chunks_mut(self.channels) {
            let time = self.frame as f32 / self.sample_rate;
            let modulation = (time * std::f32::consts::TAU * 0.63).sin()
                + 0.34 * (time * std::f32::consts::TAU * 6.1).sin();
            let delay_frames = ((0.0012 + settings.wow_flutter * (0.0022 + modulation * 0.0014))
                * self.sample_rate)
                .max(0.0) as usize;
            let read_index = (self.delay_index + self.delay[0].len()
                - delay_frames.min(self.delay[0].len() - 1))
                % self.delay[0].len();
            for channel in 0..self.channels {
                self.delay[channel][self.delay_index] = frame_samples[channel];
            }
            for (channel, sample) in frame_samples.iter_mut().enumerate().take(self.channels) {
                let original = *sample;
                let delayed = if settings.wow_flutter > 0.001 {
                    self.delay[channel][read_index]
                } else {
                    original
                };
                self.low_state[channel] += alpha * (delayed - self.low_state[channel]);
                let head = delayed + self.low_state[channel] * settings.head_character * 0.16;
                let saturated = (head * drive).tanh() / drive_norm;
                *sample = saturated + self.noise() * hiss_gain;
            }
            if self.channels >= 2 && settings.stereo_imperfection > 0.0 {
                let left = frame_samples[0];
                let right = frame_samples[1];
                let cross = settings.stereo_imperfection * 0.035;
                frame_samples[0] = left * (1.0 - cross * 0.6) + right * cross;
                frame_samples[1] = right * (1.0 - cross) + left * cross * 0.7;
            }
            for sample in frame_samples {
                *sample = sample.clamp(-1.0, 1.0);
            }
            self.delay_index = (self.delay_index + 1) % self.delay[0].len();
            self.frame += 1;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn processing_is_deterministic_bounded_and_not_a_clean_copy() {
        let settings = TapeDspSettings {
            tape_type: TapeType::TypeIi,
            saturation: 0.5,
            hiss: 0.2,
            wow_flutter: 0.3,
            head_character: 0.4,
            stereo_imperfection: 0.25,
        };
        let input: Vec<f32> = (0..4_800)
            .flat_map(|index| {
                let value = (index as f32 / 18.0).sin() * 0.7;
                [value, -value]
            })
            .collect();
        let mut first = input.clone();
        let mut second = input.clone();
        TapeProcessor::new(settings, 48_000, 2).process_interleaved(&mut first);
        TapeProcessor::new(settings, 48_000, 2).process_interleaved(&mut second);
        assert_eq!(first, second);
        assert_ne!(first, input);
        assert!(
            first
                .iter()
                .all(|sample| sample.is_finite() && (-1.0..=1.0).contains(sample))
        );
    }
}

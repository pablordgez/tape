use serde::{Deserialize, Serialize};
use std::io::{self, Read, Write};
use thiserror::Error;

pub mod decode;
pub mod dsp;
pub mod native_audio;
pub mod native_decoder;
pub mod transport;

pub const PROTOCOL_VERSION: u16 = 4;
const MINUTE_MS: u64 = 60_000;
const MAX_FRAME_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub title: String,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TapeProfile {
    pub id: String,
    pub minutes_per_side: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TapeSide {
    pub label: String,
    pub tracks: Vec<Track>,
    pub used_ms: u64,
    pub capacity_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CassetteAllocation {
    pub profile: TapeProfile,
    pub volume: usize,
    pub volume_count: usize,
    pub sides: [TapeSide; 2],
}

#[derive(Debug, Clone, Copy)]
struct Split {
    index: usize,
    side_a_used_ms: u64,
    side_b_used_ms: u64,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum AllocationError {
    #[error("track ‘{title}’ ({duration_ms} ms) is longer than the largest cassette side")]
    TrackTooLong { title: String, duration_ms: u64 },
    #[error("track durations overflow the supported range")]
    DurationOverflow,
}

pub fn standard_tapes() -> Vec<TapeProfile> {
    [
        ("C46", 23),
        ("C60", 30),
        ("C74", 37),
        ("C90", 45),
        ("C100", 50),
        ("C110", 55),
        ("C120", 60),
    ]
    .into_iter()
    .map(|(id, minutes_per_side)| TapeProfile {
        id: id.to_owned(),
        minutes_per_side,
    })
    .collect()
}

fn total_duration(tracks: &[Track]) -> Result<u64, AllocationError> {
    tracks.iter().try_fold(0_u64, |total, track| {
        total
            .checked_add(track.duration_ms)
            .ok_or(AllocationError::DurationOverflow)
    })
}

fn best_split(tracks: &[Track], capacity_ms: u64) -> Result<Option<Split>, AllocationError> {
    let total_ms = total_duration(tracks)?;
    let mut side_a_used_ms = 0_u64;
    let mut best: Option<Split> = None;

    for index in 0..=tracks.len() {
        let side_b_used_ms = total_ms - side_a_used_ms;
        if side_a_used_ms <= capacity_ms && side_b_used_ms <= capacity_ms {
            let candidate = Split {
                index,
                side_a_used_ms,
                side_b_used_ms,
            };
            let candidate_imbalance = side_a_used_ms.abs_diff(side_b_used_ms);
            let best_imbalance = best
                .map(|split| split.side_a_used_ms.abs_diff(split.side_b_used_ms))
                .unwrap_or(u64::MAX);

            if candidate_imbalance < best_imbalance
                || (candidate_imbalance == best_imbalance
                    && index > best.map(|split| split.index).unwrap_or(0))
            {
                best = Some(candidate);
            }
        }

        if let Some(track) = tracks.get(index) {
            side_a_used_ms = side_a_used_ms
                .checked_add(track.duration_ms)
                .ok_or(AllocationError::DurationOverflow)?;
        }
    }

    Ok(best)
}

fn smallest_fit(
    tracks: &[Track],
    profiles: &[TapeProfile],
) -> Result<Option<(TapeProfile, Split)>, AllocationError> {
    for profile in profiles {
        let capacity_ms = u64::from(profile.minutes_per_side) * MINUTE_MS;
        if let Some(split) = best_split(tracks, capacity_ms)? {
            return Ok(Some((profile.clone(), split)));
        }
    }
    Ok(None)
}

fn make_allocation(
    tracks: &[Track],
    profile: TapeProfile,
    split: Split,
    volume: usize,
    volume_count: usize,
) -> CassetteAllocation {
    let capacity_ms = u64::from(profile.minutes_per_side) * MINUTE_MS;
    CassetteAllocation {
        profile,
        volume,
        volume_count,
        sides: [
            TapeSide {
                label: "A".to_owned(),
                tracks: tracks[..split.index].to_vec(),
                used_ms: split.side_a_used_ms,
                capacity_ms,
            },
            TapeSide {
                label: "B".to_owned(),
                tracks: tracks[split.index..].to_vec(),
                used_ms: split.side_b_used_ms,
                capacity_ms,
            },
        ],
    }
}

pub fn allocate_album(tracks: &[Track]) -> Result<Vec<CassetteAllocation>, AllocationError> {
    if tracks.is_empty() {
        return Ok(Vec::new());
    }

    let profiles = standard_tapes();
    let largest_profile = profiles.last().expect("standard profiles are not empty");
    let largest_side_ms = u64::from(largest_profile.minutes_per_side) * MINUTE_MS;

    if let Some(track) = tracks
        .iter()
        .find(|track| track.duration_ms > largest_side_ms)
    {
        return Err(AllocationError::TrackTooLong {
            title: track.title.clone(),
            duration_ms: track.duration_ms,
        });
    }

    if let Some((profile, split)) = smallest_fit(tracks, &profiles)? {
        return Ok(vec![make_allocation(tracks, profile, split, 1, 1)]);
    }

    let mut chunks: Vec<&[Track]> = Vec::new();
    let mut start = 0;
    while start < tracks.len() {
        let mut best_end = start;
        for end in (start + 1)..=tracks.len() {
            if best_split(&tracks[start..end], largest_side_ms)?.is_some() {
                best_end = end;
            }
        }

        if best_end == start {
            let track = &tracks[start];
            return Err(AllocationError::TrackTooLong {
                title: track.title.clone(),
                duration_ms: track.duration_ms,
            });
        }

        chunks.push(&tracks[start..best_end]);
        start = best_end;
    }

    let volume_count = chunks.len();
    chunks
        .into_iter()
        .enumerate()
        .map(|(index, chunk)| {
            let (profile, split) = smallest_fit(chunk, &profiles)?
                .expect("a chunk made with the largest profile must fit");
            Ok(make_allocation(
                chunk,
                profile,
                split,
                index + 1,
                volume_count,
            ))
        })
        .collect()
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestEnvelope {
    pub protocol_version: u16,
    pub request_id: String,
    pub command: Command,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Command {
    Ping,
    AllocateCassette {
        tracks: Vec<Track>,
    },
    DecodeToWav {
        #[serde(rename = "sourcePath")]
        source_path: String,
        #[serde(rename = "destinationPath")]
        destination_path: String,
    },
    RenderTapeDsp {
        #[serde(rename = "sourcePath")]
        source_path: String,
        #[serde(rename = "destinationPath")]
        destination_path: String,
        settings: dsp::TapeDspSettings,
    },
    ConfigureTransport {
        tracks: Vec<transport::TransportTrack>,
        #[serde(rename = "startIndex")]
        start_index: usize,
    },
    PlayTransport,
    PauseTransport,
    StopTransport,
    SeekTransport {
        #[serde(rename = "positionMs")]
        position_ms: u64,
    },
    SelectTransportTrack {
        index: usize,
    },
    SetTransportGain {
        volume: f32,
        balance: f32,
    },
    ListOutputDevices,
    SelectOutputDevice {
        #[serde(rename = "deviceId")]
        device_id: String,
    },
    GetTransportStatus,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResponseEnvelope {
    pub protocol_version: u16,
    pub request_id: String,
    pub result: Response,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Response {
    Pong {
        service_version: String,
    },
    CassetteAllocated {
        cassettes: Vec<CassetteAllocation>,
    },
    MediaDecoded {
        summary: decode::DecodeSummary,
    },
    TapeDspRendered {
        summary: decode::DecodeSummary,
    },
    TransportConfigured {
        status: transport::TransportStatus,
    },
    TransportState {
        status: transport::TransportStatus,
    },
    OutputDevices {
        devices: Vec<transport::OutputDevice>,
        selected_device_id: String,
    },
    Error {
        code: String,
        message: String,
    },
}

fn handle(
    request: RequestEnvelope,
    transport_service: &mut transport::TransportService,
) -> ResponseEnvelope {
    let result = if request.protocol_version != PROTOCOL_VERSION {
        Response::Error {
            code: "protocolVersionMismatch".to_owned(),
            message: format!(
                "renderer protocol {} is incompatible with service protocol {}",
                request.protocol_version, PROTOCOL_VERSION
            ),
        }
    } else {
        match request.command {
            Command::Ping => Response::Pong {
                service_version: env!("CARGO_PKG_VERSION").to_owned(),
            },
            Command::AllocateCassette { tracks } => match allocate_album(&tracks) {
                Ok(cassettes) => Response::CassetteAllocated { cassettes },
                Err(error) => Response::Error {
                    code: "cassetteCapacityError".to_owned(),
                    message: error.to_string(),
                },
            },
            Command::DecodeToWav {
                source_path,
                destination_path,
            } => match decode::decode_to_float_wav(
                std::path::Path::new(&source_path),
                std::path::Path::new(&destination_path),
            ) {
                Ok(summary) => Response::MediaDecoded { summary },
                Err(error) => Response::Error {
                    code: "mediaDecodeError".to_owned(),
                    message: error.to_string(),
                },
            },
            Command::RenderTapeDsp {
                source_path,
                destination_path,
                settings,
            } => match decode::decode_to_tape_wav(
                std::path::Path::new(&source_path),
                std::path::Path::new(&destination_path),
                settings,
            ) {
                Ok(summary) => Response::TapeDspRendered { summary },
                Err(error) => Response::Error {
                    code: "tapeDspRenderError".to_owned(),
                    message: error.to_string(),
                },
            },
            Command::ConfigureTransport {
                tracks,
                start_index,
            } => match transport_service.configure(tracks, start_index) {
                Ok(status) => Response::TransportConfigured { status },
                Err(error) => Response::Error {
                    code: "transportConfigurationError".to_owned(),
                    message: error.to_string(),
                },
            },
            Command::PlayTransport => transport_response(transport_service.play()),
            Command::PauseTransport => transport_response(transport_service.pause()),
            Command::StopTransport => transport_response(transport_service.stop()),
            Command::SeekTransport { position_ms } => {
                transport_response(transport_service.seek(position_ms))
            }
            Command::SelectTransportTrack { index } => {
                transport_response(transport_service.select_track(index))
            }
            Command::SetTransportGain { volume, balance } => Response::TransportState {
                status: transport_service.set_gain(volume, balance),
            },
            Command::ListOutputDevices => match transport_service.list_output_devices() {
                Ok(devices) => Response::OutputDevices {
                    devices,
                    selected_device_id: transport_service.status().output_device_id,
                },
                Err(error) => Response::Error {
                    code: "outputDeviceEnumerationError".to_owned(),
                    message: error.to_string(),
                },
            },
            Command::SelectOutputDevice { device_id } => {
                transport_response(transport_service.select_output_device(device_id))
            }
            Command::GetTransportStatus => Response::TransportState {
                status: transport_service.status(),
            },
        }
    };

    ResponseEnvelope {
        protocol_version: PROTOCOL_VERSION,
        request_id: request.request_id,
        result,
    }
}

fn transport_response(
    result: Result<transport::TransportStatus, transport::TransportError>,
) -> Response {
    match result {
        Ok(status) => Response::TransportState { status },
        Err(error) => Response::Error {
            code: "transportError".to_owned(),
            message: error.to_string(),
        },
    }
}

#[derive(Debug, Error)]
pub enum ServiceError {
    #[error("I/O error: {0}")]
    Io(#[from] io::Error),
    #[error("incoming frame is too large: {0} bytes")]
    FrameTooLarge(usize),
    #[error("invalid message pack request: {0}")]
    Decode(#[from] rmp_serde::decode::Error),
    #[error("could not encode message pack response: {0}")]
    Encode(#[from] rmp_serde::encode::Error),
}

pub fn serve(mut reader: impl Read, mut writer: impl Write) -> Result<(), ServiceError> {
    let mut transport_service = transport::TransportService::with_native_audio();
    loop {
        let mut length_bytes = [0_u8; 4];
        match reader.read_exact(&mut length_bytes) {
            Ok(()) => {}
            Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
            Err(error) => return Err(error.into()),
        }

        let frame_length = u32::from_le_bytes(length_bytes) as usize;
        if frame_length > MAX_FRAME_BYTES {
            return Err(ServiceError::FrameTooLarge(frame_length));
        }

        let mut frame = vec![0_u8; frame_length];
        reader.read_exact(&mut frame)?;
        let request: RequestEnvelope = rmp_serde::from_slice(&frame)?;
        let response = handle(request, &mut transport_service);
        let response_frame = rmp_serde::to_vec_named(&response)?;

        writer.write_all(&(response_frame.len() as u32).to_le_bytes())?;
        writer.write_all(&response_frame)?;
        writer.flush()?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn track(id: &str, minutes: u64) -> Track {
        Track {
            id: id.to_owned(),
            title: format!("Track {id}"),
            duration_ms: minutes * MINUTE_MS,
        }
    }

    #[test]
    fn chooses_the_smallest_valid_profile_without_cutting_tracks() {
        let cassettes = allocate_album(&[track("1", 25), track("2", 25), track("3", 25)])
            .expect("allocation should succeed");

        assert_eq!(cassettes[0].profile.id, "C100");
        assert_eq!(cassettes[0].sides[0].tracks.len(), 2);
        assert_eq!(cassettes[0].sides[1].tracks.len(), 1);
    }

    #[test]
    fn creates_sequential_volumes_for_long_albums() {
        let tracks = [
            track("1", 30),
            track("2", 30),
            track("3", 30),
            track("4", 30),
            track("5", 30),
        ];
        let cassettes = allocate_album(&tracks).expect("allocation should succeed");

        assert_eq!(cassettes.len(), 2);
        assert_eq!(cassettes[0].profile.id, "C120");
        assert_eq!(cassettes[1].profile.id, "C60");
        assert_eq!(cassettes[0].volume_count, 2);
    }

    #[test]
    fn rejects_a_track_longer_than_a_c120_side() {
        let error = allocate_album(&[track("epic", 61)]).expect_err("track should not fit");
        assert!(matches!(error, AllocationError::TrackTooLong { .. }));
    }

    #[test]
    fn serves_a_framed_ping_request() {
        let request = RequestEnvelope {
            protocol_version: PROTOCOL_VERSION,
            request_id: "test-1".to_owned(),
            command: Command::Ping,
        };
        let frame = rmp_serde::to_vec_named(&request).expect("request should encode");
        let mut input = Vec::from((frame.len() as u32).to_le_bytes());
        input.extend(frame);
        let mut output = Vec::new();

        serve(input.as_slice(), &mut output).expect("service should complete at EOF");

        let response_length = u32::from_le_bytes(output[..4].try_into().unwrap()) as usize;
        let response: ResponseEnvelope =
            rmp_serde::from_slice(&output[4..4 + response_length]).expect("response should decode");
        assert_eq!(response.request_id, "test-1");
        assert!(matches!(response.result, Response::Pong { .. }));
    }
}

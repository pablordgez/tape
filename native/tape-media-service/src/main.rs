use std::io;

fn main() {
    if std::env::args().any(|argument| argument == "--self-check") {
        println!(
            "tape-media-service protocol {}",
            tape_media_service::PROTOCOL_VERSION
        );
        return;
    }

    if let Err(error) = tape_media_service::serve(io::stdin().lock(), io::stdout().lock()) {
        eprintln!("tape media service stopped: {error}");
        std::process::exit(1);
    }
}

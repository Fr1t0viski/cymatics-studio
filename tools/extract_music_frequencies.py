import argparse
from pathlib import Path

import librosa
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.signal import find_peaks


def parse_args():
    parser = argparse.ArgumentParser(
        description=(
            "Extract dominant music frequencies for Chladni/cymatics pattern generation."
        )
    )
    parser.add_argument(
        "--input",
        required=True,
        help="Path to the input .mp3 or .wav audio file.",
    )
    parser.add_argument(
        "--top",
        type=int,
        default=20,
        help="Number of dominant frequencies to return. Default: 20.",
    )
    parser.add_argument(
        "--min-frequency",
        type=float,
        default=20.0,
        help="Minimum frequency analyzed in Hz. Default: 20.",
    )
    parser.add_argument(
        "--max-frequency",
        type=float,
        default=5000.0,
        help="Maximum frequency analyzed in Hz. Default: 5000.",
    )
    parser.add_argument(
        "--output",
        help="Optional CSV output path.",
    )
    parser.add_argument(
        "--plot-output",
        help="Optional image path for the average-spectrum plot.",
    )
    parser.add_argument(
        "--n-fft",
        type=int,
        default=4096,
        help="STFT FFT window size. Default: 4096.",
    )
    parser.add_argument(
        "--hop-length",
        type=int,
        default=1024,
        help="STFT hop length. Default: 1024.",
    )
    return parser.parse_args()


def validate_args(args):
    input_path = Path(args.input)
    if not input_path.exists():
        raise FileNotFoundError(f"Input file not found: {input_path}")

    if input_path.suffix.lower() not in {".mp3", ".wav"}:
        raise ValueError("Input file must be .mp3 or .wav")

    if args.top < 1:
        raise ValueError("--top must be at least 1")

    if args.min_frequency <= 0:
        raise ValueError("--min-frequency must be greater than 0")

    if args.max_frequency <= args.min_frequency:
        raise ValueError("--max-frequency must be greater than --min-frequency")

    if args.n_fft < 64:
        raise ValueError("--n-fft must be at least 64")

    if args.hop_length < 1:
        raise ValueError("--hop-length must be at least 1")

    return input_path


def frequency_to_note(frequency_hz):
    if frequency_hz <= 0:
        return ""
    midi_note = librosa.hz_to_midi(frequency_hz)
    return librosa.midi_to_note(int(round(midi_note)), octave=True)


def choose_output_paths(input_path, csv_output, plot_output):
    if csv_output:
        csv_path = Path(csv_output)
    else:
        csv_path = None

    if plot_output:
        plot_path = Path(plot_output)
    elif csv_path:
        plot_path = csv_path.with_suffix(".spectrum.png")
    else:
        plot_path = input_path.with_suffix(".spectrum.png")

    return csv_path, plot_path


def load_audio(input_path):
    audio, sample_rate = librosa.load(input_path, sr=None, mono=True)
    if audio.size == 0:
        raise ValueError("Audio file is empty or could not be decoded.")
    return audio, sample_rate


def stft_average_spectrum(audio, sample_rate, n_fft, hop_length):
    stft = librosa.stft(audio, n_fft=n_fft, hop_length=hop_length)
    magnitude = np.abs(stft)
    frequencies = librosa.fft_frequencies(sr=sample_rate, n_fft=n_fft)
    times = librosa.frames_to_time(
        np.arange(magnitude.shape[1]),
        sr=sample_rate,
        hop_length=hop_length,
    )
    average_energy = magnitude.mean(axis=1)
    return frequencies, times, magnitude, average_energy


def dominant_frequencies(
    frequencies,
    times,
    magnitude,
    average_energy,
    top,
    min_frequency,
    max_frequency,
):
    frequency_mask = (frequencies >= min_frequency) & (frequencies <= max_frequency)
    filtered_frequencies = frequencies[frequency_mask]
    filtered_average_energy = average_energy[frequency_mask]
    filtered_magnitude = magnitude[frequency_mask]

    if filtered_frequencies.size == 0:
        raise ValueError("No STFT bins found in the requested frequency range.")

    peak_indices, _ = find_peaks(filtered_average_energy)
    if peak_indices.size == 0:
        peak_indices = np.arange(filtered_average_energy.size)

    ranked_peak_indices = peak_indices[
        np.argsort(filtered_average_energy[peak_indices])[::-1]
    ][:top]

    rows = []
    for index in ranked_peak_indices:
        frequency_hz = float(filtered_frequencies[index])
        peak_frame = int(np.argmax(filtered_magnitude[index]))
        rows.append(
            {
                "frequency_hz": frequency_hz,
                "note": frequency_to_note(frequency_hz),
                "average_energy": float(filtered_average_energy[index]),
                "peak_time_seconds": float(times[peak_frame]),
            }
        )

    result = pd.DataFrame(rows)
    result = result.sort_values("average_energy", ascending=False).reset_index(drop=True)
    return result, filtered_frequencies, filtered_average_energy


def save_average_spectrum_plot(
    frequencies,
    average_energy,
    selected_frequencies,
    min_frequency,
    max_frequency,
    output_path,
):
    output_path.parent.mkdir(parents=True, exist_ok=True)

    plt.figure(figsize=(12, 6))
    plt.plot(frequencies, average_energy, color="#1f77b4", linewidth=1.2)

    selected_mask = np.isin(np.round(frequencies, 8), np.round(selected_frequencies, 8))
    plt.scatter(
        frequencies[selected_mask],
        average_energy[selected_mask],
        color="#d62728",
        s=28,
        label="Dominant frequencies",
        zorder=3,
    )

    plt.title("Average Frequency Spectrum")
    plt.xlabel("Frequency (Hz)")
    plt.ylabel("Average STFT magnitude")
    plt.xlim(min_frequency, max_frequency)
    plt.grid(True, alpha=0.25)
    plt.legend()
    plt.tight_layout()
    plt.savefig(output_path, dpi=160)
    plt.close()


def main():
    args = parse_args()
    input_path = validate_args(args)
    csv_path, plot_path = choose_output_paths(input_path, args.output, args.plot_output)

    audio, sample_rate = load_audio(input_path)
    frequencies, times, magnitude, average_energy = stft_average_spectrum(
        audio,
        sample_rate,
        args.n_fft,
        args.hop_length,
    )

    table, filtered_frequencies, filtered_average_energy = dominant_frequencies(
        frequencies,
        times,
        magnitude,
        average_energy,
        args.top,
        args.min_frequency,
        args.max_frequency,
    )

    if csv_path:
        csv_path.parent.mkdir(parents=True, exist_ok=True)
        table.to_csv(csv_path, index=False)

    save_average_spectrum_plot(
        filtered_frequencies,
        filtered_average_energy,
        table["frequency_hz"].to_numpy(),
        args.min_frequency,
        args.max_frequency,
        plot_path,
    )

    print(table.to_string(index=False))
    if csv_path:
        print(f"\nCSV saved to: {csv_path}")
    print(f"Spectrum plot saved to: {plot_path}")


if __name__ == "__main__":
    main()

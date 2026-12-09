"""Save circuit and result plots without opening interactive windows."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from qiskit import QuantumCircuit
from qiskit.quantum_info import Statevector
from qiskit.visualization import plot_bloch_multivector, plot_histogram


def save_visualizations(
    circuit: QuantumCircuit,
    state: Statevector,
    counts: dict[str, int],
    output_dir: Path,
    slug: str,
    show_bloch: bool = False,
) -> list[Path]:
    """Save the circuit diagram, count histogram, and optional Bloch sphere."""
    output_dir.mkdir(parents=True, exist_ok=True)
    outputs = []

    circuit_path = output_dir / f"{slug}-circuit.png"
    circuit.draw(output="mpl", fold=-1, filename=str(circuit_path))
    outputs.append(circuit_path)

    histogram_path = output_dir / f"{slug}-histogram.png"
    figure = plot_histogram(counts, title=f"{slug.replace('-', ' ').title()} measurement counts")
    figure.savefig(histogram_path, bbox_inches="tight")
    plt.close(figure)
    outputs.append(histogram_path)

    if show_bloch and circuit.num_qubits == 1:
        bloch_path = output_dir / f"{slug}-bloch.png"
        figure = plot_bloch_multivector(state)
        figure.savefig(bloch_path, bbox_inches="tight")
        plt.close(figure)
        outputs.append(bloch_path)
    return outputs

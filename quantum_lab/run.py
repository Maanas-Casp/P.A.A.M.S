"""Run one or all Quantum Lab experiments and save plots locally."""

import argparse
from pathlib import Path

from quantum_lab.experiments import EXPERIMENTS
from quantum_lab.simulations import simulate_counts, state_before_measurement
from quantum_lab.visualizations import save_visualizations
from qiskit import QuantumCircuit
from qiskit.quantum_info import Statevector


def run_experiment(name: str, shots: int, output_dir: Path) -> dict:
    experiment = EXPERIMENTS[name]
    circuit = experiment.circuit_factory()
    state = state_before_measurement(circuit)
    counts = simulate_counts(circuit, shots)
    probabilities = state.probabilities_dict()
    outputs = save_visualizations(
        circuit, state, counts, output_dir, name, experiment.show_bloch
    )

    print(f"\n{experiment.name}\nObjective: {experiment.objective}")
    print(f"Gates: {experiment.explanation}")
    if name == "states":
        print("Reference basis states: |0⟩ = [1, 0] with probabilities {0: 1}; "
              "|1⟩ = [0, 1] with probabilities {1: 1}.")
    if name == "gates":
        print("Each gate applied independently to |+⟩ = (|0⟩ + |1⟩)/√2:")
        for gate_name in ("X", "Y", "Z", "H", "S", "T"):
            gate_circuit = QuantumCircuit(1)
            gate_circuit.h(0)
            getattr(gate_circuit, gate_name.lower())(0)
            gate_state = Statevector.from_instruction(gate_circuit)
            print(f"  {gate_name}: {gate_state}; probabilities {gate_state.probabilities_dict()}")
    print("Circuit:")
    print(circuit.draw(output="text"))
    print(f"State vector (before measurement): {state}")
    print(f"Theoretical probabilities: {probabilities}")
    print(f"Simulated counts ({shots} shots): {counts}")
    print(f"Interpretation: {experiment.interpretation}")
    print("Visualizations:")
    for path in outputs:
        print(f"  {path}")
    return {"state": state, "probabilities": probabilities, "counts": counts, "outputs": outputs}


def main() -> None:
    parser = argparse.ArgumentParser(description="Run local Quantum Lab experiments")
    parser.add_argument("experiment", nargs="?", choices=[*EXPERIMENTS, "all"], default="all")
    parser.add_argument("--shots", type=int, default=1024)
    parser.add_argument("--output", type=Path, default=Path(__file__).parent / "output")
    args = parser.parse_args()
    if args.shots <= 0:
        parser.error("--shots must be a positive integer")

    selected = EXPERIMENTS if args.experiment == "all" else {args.experiment: EXPERIMENTS[args.experiment]}
    for name in selected:
        run_experiment(name, args.shots, args.output)


if __name__ == "__main__":
    main()

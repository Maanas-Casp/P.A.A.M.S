"""Local state-vector and shot-based simulation helpers."""

from qiskit import QuantumCircuit, transpile
from qiskit.quantum_info import Statevector
from qiskit_aer import AerSimulator


def state_before_measurement(circuit: QuantumCircuit) -> Statevector:
    """Return the ideal state by dropping terminal measurements."""
    unitary_part = circuit.remove_final_measurements(inplace=False)
    return Statevector.from_instruction(unitary_part)


def simulate_counts(circuit: QuantumCircuit, shots: int = 1024) -> dict[str, int]:
    """Run a measured circuit on the local Qiskit Aer simulator."""
    if shots <= 0:
        raise ValueError("shots must be a positive integer")
    simulator = AerSimulator()
    compiled = transpile(circuit, simulator)
    return simulator.run(compiled, shots=shots, seed_simulator=7).result().get_counts()

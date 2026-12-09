"""Circuit definitions and educational descriptions for the Quantum Lab."""

from dataclasses import dataclass
from typing import Callable

from qiskit import QuantumCircuit


@dataclass(frozen=True)
class Experiment:
    """One runnable experiment and the circuit used to demonstrate it."""

    name: str
    objective: str
    explanation: str
    interpretation: str
    circuit_factory: Callable[[], QuantumCircuit]
    show_bloch: bool = False


def qubit_states() -> QuantumCircuit:
    circuit = QuantumCircuit(1, 1)
    circuit.h(0)
    circuit.measure(0, 0)
    return circuit


def basic_gates() -> QuantumCircuit:
    circuit = QuantumCircuit(1, 1)
    circuit.x(0)
    circuit.y(0)
    circuit.z(0)
    circuit.h(0)
    circuit.s(0)
    circuit.t(0)
    circuit.measure(0, 0)
    return circuit


def multi_qubit() -> QuantumCircuit:
    circuit = QuantumCircuit(2, 2)
    circuit.x(0)  # Prepare q0=1, q1=0 (displayed as |01⟩ in Qiskit's bit order).
    circuit.cx(0, 1)
    circuit.x(0)  # Leave different qubit values so SWAP is observable.
    circuit.swap(0, 1)
    circuit.measure([0, 1], [0, 1])
    return circuit


def entanglement() -> QuantumCircuit:
    circuit = QuantumCircuit(2, 2)
    circuit.h(0)
    circuit.cx(0, 1)
    circuit.measure([0, 1], [0, 1])
    return circuit


def measurement() -> QuantumCircuit:
    circuit = QuantumCircuit(1, 1)
    circuit.h(0)
    circuit.measure(0, 0)
    return circuit


def visualization() -> QuantumCircuit:
    circuit = QuantumCircuit(1, 1)
    circuit.h(0)
    circuit.t(0)
    circuit.measure(0, 0)
    return circuit


EXPERIMENTS = {
    "states": Experiment(
        "Qubit and Quantum States",
        "Compare |0⟩, |1⟩ and an equal superposition.",
        "A qubit state is a pair of complex amplitudes. X prepares |1⟩; H maps |0⟩ to (|0⟩ + |1⟩)/√2.",
        "The Hadamard state gives approximately equal 0 and 1 counts over many shots.",
        qubit_states,
        show_bloch=True,
    ),
    "gates": Experiment(
        "Basic Quantum Gates",
        "Apply Pauli-X, Y, Z, Hadamard, S and T in sequence.",
        "X, Y and Z are Pauli rotations; H changes between basis and superposition; S and T add phase.",
        "Some gates change only phase, which a computational-basis measurement alone cannot distinguish.",
        basic_gates,
        show_bloch=True,
    ),
    "multi": Experiment(
        "Multi-Qubit Systems",
        "Use a two-qubit tensor-product state with controlled-NOT and SWAP operations.",
        "The joint state uses tensor products (|a⟩⊗|b⟩); CX flips its target only when its control is 1. A second X leaves different qubit values so SWAP's exchange is visible.",
        "The circuit passes through |11⟩ after CX, then SWAP changes it to |01⟩. Bit-string order is classical bit 1 then bit 0.",
        multi_qubit,
    ),
    "entanglement": Experiment(
        "Quantum Entanglement",
        "Create and measure a Bell pair.",
        "H creates a superposition and CX correlates the qubits, giving (|00⟩ + |11⟩)/√2.",
        "Only 00 and 11 should appear (up to sampling variation), showing correlated outcomes.",
        entanglement,
    ),
    "measurement": Experiment(
        "Quantum Measurement",
        "Compare a theoretical probability distribution with repeated shots.",
        "Born's rule squares each state's amplitude magnitude to give its measurement probability.",
        "Finite shot counts fluctuate around the theoretical 50/50 result.",
        measurement,
    ),
    "visualization": Experiment(
        "Quantum Circuit Visualisation",
        "Generate a circuit diagram, single-qubit Bloch sphere and measurement histogram.",
        "A Bloch sphere represents a pure single-qubit state; the histogram summarizes sampled outcomes.",
        "The circuit, state sphere and counts show complementary views of the same local simulation.",
        visualization,
        show_bloch=True,
    ),
}

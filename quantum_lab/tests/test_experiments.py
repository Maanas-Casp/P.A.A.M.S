from pathlib import Path

import pytest

from quantum_lab.experiments import EXPERIMENTS
from quantum_lab.simulations import simulate_counts, state_before_measurement
from quantum_lab.visualizations import save_visualizations


@pytest.mark.parametrize("name", list(EXPERIMENTS))
def test_experiment_builds_and_simulates(name):
    circuit = EXPERIMENTS[name].circuit_factory()
    assert circuit.num_qubits > 0
    counts = simulate_counts(circuit, shots=256)
    assert sum(counts.values()) == 256
    assert set(counts).issubset(set(state_before_measurement(circuit).probabilities_dict()))


def test_superposition_and_bell_probabilities():
    state = state_before_measurement(EXPERIMENTS["states"].circuit_factory())
    assert state.probabilities_dict() == pytest.approx({"0": 0.5, "1": 0.5})

    bell = state_before_measurement(EXPERIMENTS["entanglement"].circuit_factory())
    assert bell.probabilities_dict() == pytest.approx({"00": 0.5, "11": 0.5})


def test_visualizations_are_written(tmp_path: Path):
    experiment = EXPERIMENTS["visualization"]
    circuit = experiment.circuit_factory()
    outputs = save_visualizations(
        circuit,
        state_before_measurement(circuit),
        simulate_counts(circuit, 128),
        tmp_path,
        "visualization",
        show_bloch=True,
    )
    assert len(outputs) == 3
    assert all(path.is_file() and path.stat().st_size > 0 for path in outputs)


def test_measurement_shots_must_be_positive():
    import pytest

    with pytest.raises(ValueError, match="positive"):
        simulate_counts(EXPERIMENTS["states"].circuit_factory(), shots=0)

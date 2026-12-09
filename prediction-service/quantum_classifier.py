"""Small, simulator-backed quantum-kernel fraud classifier for the demo."""

import math

import numpy as np
from qiskit import QuantumCircuit
from qiskit.quantum_info import Statevector


FEATURES = ["amount_log", "distance_from_origin_km", "is_international", "rapid_fire"]
N_QUBITS = len(FEATURES)


def _features(row):
    """Map differently scaled transaction fields to four circuit angles in [0, pi]."""
    amount = float(row.get("amount_log", 0) or 0)
    distance = float(row.get("distance_from_origin_km", 0) or 0)
    values = [
        min(max(amount / math.log1p(10000), 0.0), 1.0),
        min(max(distance / 3000.0, 0.0), 1.0),
        float(bool(row.get("is_international", False))),
        float(bool(row.get("rapid_fire", False))),
    ]
    return np.asarray(values, dtype=float) * math.pi


def _embed(row):
    """Create an entangled feature-map state; amplitudes encode transaction data."""
    angles = _features(row)
    circuit = QuantumCircuit(N_QUBITS)
    for qubit, angle in enumerate(angles):
        circuit.h(qubit)
        circuit.ry(float(angle), qubit)
        circuit.rz(float(angle), qubit)
    # ZZ-style pair interactions let the feature map express feature combinations.
    for qubit in range(N_QUBITS):
        nxt = (qubit + 1) % N_QUBITS
        circuit.cx(qubit, nxt)
        circuit.rz(float(2 * angles[qubit] * angles[nxt] / math.pi), nxt)
        circuit.cx(qubit, nxt)
    return np.asarray(Statevector.from_instruction(circuit).data, dtype=complex)


def _synthetic_training_data(n=160, seed=17):
    """Reproducible demo data with a documented synthetic rule label."""
    rng = np.random.default_rng(seed)
    rows, labels = [], []
    for _ in range(n):
        suspicious = bool(rng.random() < 0.28)
        high_amount = rng.random() < (0.72 if suspicious else 0.15)
        distance = rng.uniform(650, 3000) if suspicious and rng.random() < 0.62 else rng.uniform(0, 650)
        rapid = rng.random() < (0.58 if suspicious else 0.08)
        international = rng.random() < (0.52 if suspicious else 0.12)
        amount = rng.uniform(1500, 9000) if high_amount else rng.uniform(10, 1500)
        row = {
            "amount_log": math.log1p(amount),
            "distance_from_origin_km": distance,
            "is_international": international,
            "rapid_fire": rapid,
        }
        # Synthetic target is for demonstrating the pipeline only, not real fraud truth.
        label = int(high_amount and (distance > 500 or rapid or international))
        rows.append(row)
        labels.append(label)
    return rows, np.asarray(labels, dtype=int)


class QuantumKernelFraudModel:
    """Quantum fidelity kernel with a small regularized logistic classifier."""

    def __init__(self):
        rows, labels = _synthetic_training_data()
        rng = np.random.default_rng(42)
        indices = rng.permutation(len(rows))
        split = int(len(rows) * 0.75)
        train_indices, test_indices = indices[:split], indices[split:]
        train_rows = [rows[i] for i in train_indices]
        test_rows = [rows[i] for i in test_indices]
        y_train, y_test = labels[train_indices], labels[test_indices]
        self.train_states = np.vstack([_embed(row) for row in train_rows])
        train_kernel = np.abs(self.train_states @ self.train_states.conj().T) ** 2
        # Optimize logistic loss over quantum-kernel similarities. Class weights
        # counter the deliberately imbalanced synthetic fraud labels.
        positive_weight = len(y_train) / max(2 * int(y_train.sum()), 1)
        negative_weight = len(y_train) / max(2 * int((1 - y_train).sum()), 1)
        sample_weights = np.where(y_train == 1, positive_weight, negative_weight)
        self.weights = np.zeros(len(y_train), dtype=float)
        self.intercept = 0.0
        for _ in range(500):
            logits = np.clip(train_kernel @ self.weights + self.intercept, -30, 30)
            probabilities = 1 / (1 + np.exp(-logits))
            error = (probabilities - y_train) * sample_weights
            self.weights -= 0.1 * ((train_kernel.T @ error) / len(y_train) + 0.01 * self.weights)
            self.intercept -= 0.1 * float(error.mean())

        test_states = np.vstack([_embed(row) for row in test_rows])
        test_kernel = np.abs(test_states @ self.train_states.conj().T) ** 2
        probabilities = self._probabilities(test_kernel)
        predictions = (probabilities >= 0.5).astype(int)
        true_positive = int(((predictions == 1) & (y_test == 1)).sum())
        false_positive = int(((predictions == 1) & (y_test == 0)).sum())
        false_negative = int(((predictions == 0) & (y_test == 1)).sum())
        precision = true_positive / max(true_positive + false_positive, 1)
        recall = true_positive / max(true_positive + false_negative, 1)
        f1 = 2 * precision * recall / max(precision + recall, 1e-12)
        self.metrics = {
            "model": "Quantum fidelity-kernel logistic classifier (Qiskit Statevector simulator)",
            "qubits": N_QUBITS,
            "encoded_features": FEATURES,
            "training_rows": len(train_rows),
            "test_rows": len(test_rows),
            "label_source": "synthetic rule labels; demo only",
            "accuracy": round(float((predictions == y_test).mean()), 4),
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(f1, 4),
            "inference": "local statevector simulation; no quantum hardware",
        }

    def _probabilities(self, kernel):
        logits = np.clip(kernel @ self.weights + self.intercept, -30, 30)
        return 1 / (1 + np.exp(-logits))

    def predict_probability(self, row):
        state = _embed(row)
        kernel = np.abs(state @ self.train_states.conj().T) ** 2
        return float(self._probabilities(kernel.reshape(1, -1))[0])

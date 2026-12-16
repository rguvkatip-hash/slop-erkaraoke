from typing import Optional, Tuple, List


def detect_pitch_yin(
    frame: List[float],
    sample_rate: int,
    fmin: float = 75.0,
    fmax: float = 1000.0,
    threshold: float = 0.15,
) -> Tuple[Optional[float], float]:
    """
    YIN fundamental frequency (F0) estimator.
    Returns (f0_hz, confidence) where confidence is in [0, 1].
    """
    n = len(frame)
    if n < 64 or sample_rate <= 0:
        return None, 0.0

    min_tau = max(2, int(sample_rate / fmax))
    max_tau = min(n // 2, int(sample_rate / fmin))
    if max_tau <= min_tau:
        return None, 0.0

    # Step 1 & 2: Difference function
    diff = [0.0] * (max_tau + 1)
    half = n // 2
    for tau in range(1, max_tau + 1):
        acc = 0.0
        for i in range(half):
            d = frame[i] - frame[i + tau]
            acc += d * d
        diff[tau] = acc

    # Step 3: Cumulative mean normalized difference function (CMNDF)
    cmndf = [1.0] * (max_tau + 1)
    running_sum = 0.0
    for tau in range(1, max_tau + 1):
        running_sum += diff[tau]
        if running_sum > 1e-9:
            cmndf[tau] = diff[tau] * tau / running_sum
        else:
            cmndf[tau] = 1.0

    # Step 4: Absolute threshold
    tau_est = -1
    for tau in range(min_tau, max_tau + 1):
        if cmndf[tau] < threshold:
            while tau + 1 <= max_tau and cmndf[tau + 1] < cmndf[tau]:
                tau += 1
            tau_est = tau
            break

    if tau_est == -1:
        # Fallback to minimum in range if reasonably periodic
        best_tau = min(range(min_tau, max_tau + 1), key=lambda t: cmndf[t])
        if cmndf[best_tau] > 0.45:
            return None, 0.0
        tau_est = best_tau

    # Step 5: Parabolic interpolation
    better_tau = float(tau_est)
    if 1 <= tau_est < max_tau:
        s0 = cmndf[tau_est - 1]
        s1 = cmndf[tau_est]
        s2 = cmndf[tau_est + 1]
        denom = 2.0 * (2.0 * s1 - s2 - s0)
        if abs(denom) > 1e-9:
            better_tau = tau_est + (s2 - s0) / denom

    if better_tau <= 0:
        return None, 0.0

    f0 = sample_rate / better_tau
    confidence = max(0.0, min(1.0, 1.0 - cmndf[tau_est]))
    return round(f0, 2), round(confidence, 3)

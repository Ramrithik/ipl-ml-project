"""Monte Carlo simulation engine for chase and first-innings outcome distributions."""
from __future__ import annotations

import numpy as np


def run_simulation(
    innings_type: str = "chase",
    current_score: int = 85,
    wickets_lost: int = 3,
    overs_completed: float = 10.0,
    overs_limit: int = 20,
    target_score: int = 180,
    num_simulations: int = 1000,
) -> dict:
    """Run vectorized Monte Carlo ball-by-ball simulations."""
    rng = np.random.default_rng(42)
    balls_bowled = int(overs_completed) * 6 + int(round((overs_completed % 1) * 10))
    balls_remaining = max(0, overs_limit * 6 - balls_bowled)
    wickets_remaining = max(0, 10 - wickets_lost)

    # T20 ball outcome probabilities adjusted gently by phase & wickets left
    outcomes = np.array([0, 1, 2, 3, 4, 6])
    final_scores = np.empty(num_simulations, dtype=np.int32)
    final_wickets = np.empty(num_simulations, dtype=np.int32)

    for i in range(num_simulations):
        score = current_score
        wkts = wickets_lost
        for b in range(balls_remaining):
            if wkts >= 10:
                break
            if innings_type == "chase" and score >= target_score:
                break
            over_idx = (balls_bowled + b) // 6
            # Slightly higher scoring and wicket risk in death overs
            if over_idx < 6:
                w_prob = 0.042
                r_probs = [0.38, 0.31, 0.07, 0.01, 0.16, 0.07]
            elif over_idx < 15:
                w_prob = 0.046
                r_probs = [0.31, 0.42, 0.08, 0.01, 0.12, 0.06]
            else:
                w_prob = 0.075
                r_probs = [0.25, 0.32, 0.10, 0.01, 0.17, 0.15]

            # Lower order scores slightly slower
            if wkts >= 7:
                r_probs = [0.44, 0.33, 0.06, 0.01, 0.10, 0.06]
                w_prob += 0.03

            if rng.random() < w_prob:
                wkts += 1
            else:
                score += int(rng.choice(outcomes, p=r_probs))

        final_scores[i] = score
        final_wickets[i] = wkts

    hist_counts, hist_edges = np.histogram(final_scores, bins=14)
    distribution = [
        {
            "range": f"{int(hist_edges[i])}-{int(hist_edges[i + 1])}",
            "count": int(hist_counts[i]),
            "pct": round(float(hist_counts[i]) * 100.0 / num_simulations, 1),
        }
        for i in range(len(hist_counts))
    ]

    result = {
        "innings_type": innings_type,
        "num_simulations": num_simulations,
        "balls_remaining": balls_remaining,
        "wickets_remaining": wickets_remaining,
        "mean_score": round(float(np.mean(final_scores)), 1),
        "median_score": round(float(np.median(final_scores)), 1),
        "std_dev": round(float(np.std(final_scores)), 1),
        "p10_score": int(np.percentile(final_scores, 10)),
        "p25_score": int(np.percentile(final_scores, 25)),
        "p75_score": int(np.percentile(final_scores, 75)),
        "p90_score": int(np.percentile(final_scores, 90)),
        "min_score": int(np.min(final_scores)),
        "max_score": int(np.max(final_scores)),
        "avg_wickets_lost": round(float(np.mean(final_wickets)), 1),
        "distribution": distribution,
    }

    if innings_type == "chase":
        wins = int(np.sum(final_scores >= target_score))
        ties = int(np.sum(final_scores == target_score - 1))
        losses = num_simulations - wins - ties
        result.update({
            "target_score": target_score,
            "runs_required": max(0, target_score - current_score),
            "win_probability": round(wins * 100.0 / num_simulations, 1),
            "tie_probability": round(ties * 100.0 / num_simulations, 1),
            "loss_probability": round(losses * 100.0 / num_simulations, 1),
        })
    return result

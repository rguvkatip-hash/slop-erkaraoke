from typing import Dict, List


def generate_result_report(scores: Dict, alignment: Dict, rhythm: Dict) -> Dict:
    final_score = scores["final_score"]
    timeline: List[Dict] = alignment.get("timeline", [])

    if final_score >= 90:
        verdict = "Блестящее выступление!"
    elif final_score >= 80:
        verdict = "Отличное исполнение!"
    elif final_score >= 65:
        verdict = "Хороший результат!"
    elif final_score >= 45:
        verdict = "Неплохо, есть над чем поработать"
    else:
        verdict = "Нужна дополнительная практика"

    best_fragment = None
    weakest_fragment = None
    scored_points = [p for p in timeline if p.get("accuracy") is not None]
    if scored_points:
        best_pt = max(scored_points, key=lambda p: p["accuracy"])
        weak_pt = min(scored_points, key=lambda p: p["accuracy"])
        best_fragment = {
            "time_sec": best_pt["time"],
            "accuracy": best_pt["accuracy"],
            "label": f"Фрагмент на {best_pt['time']} сек (точность {best_pt['accuracy']}%)",
        }
        weakest_fragment = {
            "time_sec": weak_pt["time"],
            "accuracy": weak_pt["accuracy"],
            "label": f"Фрагмент на {weak_pt['time']} сек (точность {weak_pt['accuracy']}%)",
        }

    recommendations: List[str] = []
    pitch = scores.get("pitch_score")
    if pitch is not None and pitch < 75:
        recommendations.append("Потренируйте интонирование в медленном темпе (0.85x), ориентируясь на эталонную линию нот.")
    if scores["timing_score"] < 75:
        if rhythm.get("early_count", 0) > rhythm.get("late_count", 0):
            recommendations.append("Вы немного опережаете доли такта — старайтесь вступать чуть спокойнее, слушая бит.")
        else:
            recommendations.append("Зафиксированы небольшие опоздания на вступлениях фраз — следите за подсветкой строки заранее.")
    if scores["stability_score"] < 75:
        recommendations.append("Уделите внимание опоре дыхания на длинных нотах, чтобы избежать резких скачков высоты тона.")
    if scores["completeness_score"] < 80:
        recommendations.append("Исполняйте фразы до конца, не обрывая последние слоги перед паузами.")
    if scores["dynamics_score"] < 75:
        recommendations.append("Держите стабильное расстояние до микрофона (10–15 см), чтобы избежать резких перепадов громкости.")
    if not recommendations:
        recommendations.append("Отличный баланс интонирования, ритма и динамики! Попробуйте более сложный трек или смену тональности.")

    return {
        "final_score": scores["final_score"],
        "verdict": verdict,
        "metrics": {
            "pitch_accuracy": scores["pitch_score"],
            "timing_accuracy": scores["timing_score"],
            "note_stability": scores["stability_score"],
            "completeness": scores["completeness_score"],
            "dynamics": scores["dynamics_score"],
        },
        "weights": scores["weights"],
        "warnings": scores["warnings"],
        "timeline": timeline,
        "best_fragment": best_fragment,
        "weakest_fragment": weakest_fragment,
        "recommendations": recommendations,
        "rhythm_details": rhythm,
        "note_hits": alignment.get("note_hits", 0),
        "note_total": alignment.get("note_total", 0),
    }

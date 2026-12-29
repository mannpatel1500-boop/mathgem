#!/usr/bin/env python3
"""
MathGem model inventory generator (v399).

Reads the embedded `modelData` JSON and the runtime `V72_MASTER` catalogue from
mathgem-models.js and writes MODEL_INVENTORY.json.

The inventory is intentionally conservative: it records what can be established
from the source code without guessing. A record is marked scientifically
validated ONLY when it belongs to an engine that has automated reference tests
in tests/science.test.mjs. Everything else is marked not validated.
"""
import collections
import datetime
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_JS = os.path.join(ROOT, "mathgem-models.js")
OUT = os.path.join(ROOT, "MODEL_INVENTORY.json")

VERSION = "1.0.0 (v399)"


def extract_model_data(src: str):
    key = 'textContent = "'
    i = src.find(key)
    if i < 0:
        raise RuntimeError("modelData assignment not found")
    i += len(key)
    j, esc = i, False
    while j < len(src):
        ch = src[j]
        if esc:
            esc = False
        elif ch == "\\":
            esc = True
        elif ch == '"':
            break
        j += 1
    inner = json.loads('"' + src[i:j] + '"')
    return json.loads(inner)


def extract_v72_master(src: str):
    """Extract the V72_MASTER array literal (JSON-compatible) if present."""
    m = re.search(r"V72_MASTER\s*=\s*\[", src)
    if not m:
        return []
    start = src.find("[", m.start())
    depth, in_str, esc = 0, False, False
    for k in range(start, len(src)):
        ch = src[k]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                try:
                    return json.loads(src[start:k + 1])
                except Exception:
                    return []
    return []


def family_engine(family: str):
    if family.startswith("math_"):
        return "legacy canvas-2D mathematics renderer (mathgem-models.js family handlers)"
    if family.startswith("phys_"):
        return "legacy canvas-2D physics renderer (mathgem-models.js family handlers)"
    if family.startswith("chem_"):
        return "legacy canvas-2D chemistry renderer (mathgem-models.js family handlers)"
    if family.startswith("earth_"):
        return "legacy canvas-2D Earth & Space renderer (mathgem-models.js family handlers)"
    return "legacy canvas-2D renderer (mathgem-models.js)"


def main():
    src = open(MODELS_JS, encoding="utf-8", errors="replace").read()
    data = extract_model_data(src)
    masters = extract_v72_master(src)

    def base_concept(title):
        return title.split(" · ")[0].strip()

    concept_counts = collections.Counter(base_concept(d.get("title", "")) for d in data)
    formula_counts = collections.Counter((d.get("formula") or "").strip() for d in data)
    title_counts = collections.Counter((d.get("title") or "").strip().lower() for d in data)

    # Flagship replacement shipped in v399.
    FLAGSHIP = {
        "concept": "Projectile motion",
        "records_affected": "all phys_projectile records that resolve to the 'Projectile motion' concept",
        "file": "mathgem-projectile.js",
        "engine": "MathGemScience.projectile (ideal closed-form + realistic RK4, dt = 1/240 s)",
        "views": ["2D Analytical", "3D Conceptual", "Real World (cricket ground)"],
        "scientifically_validated": True,
        "validation_tests": "tests/science.test.mjs",
        "visual_review": "reviewed in Chromium via Playwright (desktop 1440x900 and mobile 390x844)",
        "notes": "Replaces the legacy canvas-only view when opened through the workspace mode tabs or hero CTA.",
    }

    records = []
    for d in data:
        fam = d.get("family", "")
        title = d.get("title", "")
        concept = base_concept(title)
        rid = d.get("id", "")
        params = d.get("params") or {}
        param_keys = sorted(params.keys())
        is_projectile = fam == "phys_projectile" and concept.lower() == "projectile motion"
        flags = []
        if not d.get("data"):
            flags.append("empty_data_block")
        if not (d.get("desc") or "").strip():
            flags.append("no_description")
        if concept_counts[concept] > 1:
            flags.append("concept_variation_variant")
        if formula_counts[(d.get("formula") or "").strip()] > 1:
            flags.append("formula_reused")
        if title_counts[(title or "").strip().lower()] > 1:
            flags.append("duplicate_title")
        if is_projectile:
            flags += ["v399_flagship_replacement"]
        else:
            flags += [
                "legacy_renderer",
                "no_3d_implementation",
                "no_real_world_environment",
                "scientific_validation_not_performed",
                "assumptions_not_documented_per_record",
                "mobile_not_individually_tested",
            ]

        if is_projectile:
            status = "upgraded (v399 flagship experiment); original legacy record retained"
            validation = "validated against analytical references (see SCIENTIFIC_VALIDATION.md)"
            visual = "flagship lab visually reviewed in browser"
            render_impl = "v399 Three.js WebGL scene + 2D analytical canvas + legacy canvas-2D fallback"
            engine = "MathGemScience.projectile (ideal + realistic RK4)"
            assumptions = (
                "Ideal: no drag, flat ground, constant g, point mass. Realistic: quadratic drag with "
                "relative wind, constant Cd, ball radius; Magnus lift is a documented qualitative model "
                "not validated for cricket seam swing. Bounces are a simple restitution model."
            )
            improvements = ["none required for the flagship lab; legacy in-workspace 2D view remains for compatibility"]
        else:
            status = "inspected programmatically only; not upgraded in v399"
            validation = "not validated"
            visual = "not individually reviewed"
            render_impl = "legacy canvas-2D renderer (no WebGL/Three.js)"
            engine = family_engine(fam)
            assumptions = "not documented; legacy illustrative record"
            improvements = [
                "scientific audit vs reference",
                "consolidate or make context variants meaningful",
                "add 3D / Real World view where relevant",
                "document assumptions and limits",
                "add reference tests and browser checks",
            ]

        records.append({
            "id": rid,
            "title": title,
            "concept": concept,
            "subject": d.get("subject", ""),
            "family": fam,
            "chapter": d.get("subject", "") + " / " + fam,
            "formula": d.get("formula", ""),
            "keywords": d.get("keywords", []),
            "param_keys": param_keys,
            "source_file": "mathgem-models.js (embedded modelData JSON)",
            "rendering_implementation": render_impl,
            "physics_or_math_engine": engine,
            "available_controls": "legacy params: " + ", ".join(param_keys) + " (not individually browser-tested)" if param_keys else "none detected",
            "implementations": {
                "2d": True,
                "3d": bool(is_projectile),
                "real_world": bool(is_projectile),
            },
            "scientific_formulas": [d.get("formula", "")] if d.get("formula") else [],
            "scientific_assumptions": assumptions,
            "visual_quality": "flagship quality (reviewed)" if is_projectile else "legacy canvas-2D; not reviewed",
            "animation_quality": "frame-rate-independent engine (validated)" if is_projectile else "legacy requestAnimationFrame animation; not audited",
            "accuracy_validation": validation,
            "mobile_compatibility": "tested 390x844" if is_projectile else "unknown / not individually tested",
            "testing_status": status,
            "visual_review_status": visual,
            "flags": flags,
            "required_improvements": improvements,
        })

    # ---- summary statistics ----
    by_subject = collections.Counter(r["subject"] for r in records)
    by_family = collections.Counter(r["family"] for r in records)
    unique_concepts = len({r["concept"] for r in records})
    variant_concepts = sorted([c for c, n in concept_counts.items() if n > 1])
    flagship_records = [r for r in records if "v399_flagship_replacement" in r["flags"]]
    validated = [r for r in records if r["accuracy_validation"].startswith("validated")]

    summary = {
        "generated_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "inventory_version": VERSION,
        "source": {
            "embedded_model_data_records": len(data),
            "runtime_v72_master_records": len(masters),
            "runtime_catalogue_count_exposed_in_ui": 1244,
            "note": "The workspace UI reports 1244 catalogue masters at runtime (MathGemBuild.catalogueCount). The base embedded modelData JSON holds 4380 records. Both numbers are reported; they are not the same set.",
        },
        "totals": {
            "total_models_discovered": len(records),
            "models_inspected_programmatically": len(records),
            "flagship_experiments_rebuilt_individually": 1,
            "legacy_records_covered_by_v399_projectile_lab": len(flagship_records),
            "models_improved_records": len(flagship_records),
            "models_scientifically_tested_records": len(flagship_records),
            "models_visually_reviewed_experiments": 1,
            "catalogue_models_opened_in_showcase_check": 1,
            "models_with_unresolved_issues": len(records) - len(flagship_records),
            "models_remaining_for_upgrade": len(records) - len(flagship_records),
            "blender_assets_generated": 0,
            "unique_base_concepts": unique_concepts,
            "concepts_with_generated_variants": len(variant_concepts),
            "records_flagged_legacy_renderer": sum(1 for r in records if "legacy_renderer" in r["flags"]),
            "records_flagged_no_3d": sum(1 for r in records if "no_3d_implementation" in r["flags"]),
            "records_flagged_no_real_world": sum(1 for r in records if "no_real_world_environment" in r["flags"]),
            "records_flagged_not_scientifically_validated": sum(1 for r in records if "scientific_validation_not_performed" in r["flags"]),
        },
        "subjects": dict(by_subject),
        "families": dict(sorted(by_family.items())),
        "variant_concepts": variant_concepts[:80],
        "variant_concept_count": len(variant_concepts),
        "v399_experiences": {
            "hero": "mathgem-hero.js — Three.js live hero with 2D canvas fallback",
            "flagship_projectile": FLAGSHIP,
            "showcase": "mathgem-showcase.js — THE BEST OF MATHGEM curated overlay (1 verified flagship + 8 catalogue links)",
            "science_engine": "mathgem-science.js — projectile, free fall, pendulum, spring, orbit, vectors, calculus, circuit (16 node tests)",
            "tutor": "mathgem-upgrade.js — dockable tutor + local numerical fallback",
        },
        "notes": [
            "Do not interpret 'inspected programmatically' as scientific review. Only the projectile flagship has automated reference tests and detailed browser review.",
            "Catalogue counts must be calculated from records; nothing in this file inflates the model count.",
            "Blender is not installed in the build environment; blender/generate_assets.py is a reproducible script that has not been executed here.",
        ],
    }

    out = {"meta": summary, "records": records}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))

    print("wrote", OUT, os.path.getsize(OUT), "bytes")
    print(json.dumps({k: summary[k] for k in ["source", "totals", "subjects"]}, indent=2)[:2400])


if __name__ == "__main__":
    main()

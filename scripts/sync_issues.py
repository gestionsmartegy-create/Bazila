#!/usr/bin/env python3
"""Synchronise les user stories markdown vers les issues GitHub.

Format attendu dans docs/user-stories/*.md :

    <!-- figma-file: CLÉ -->          (facultatif, une fois par fichier : autre fichier Figma)
    ### US-ACH-001 · Parcourir le catalogue
    labels: role:acheteur, epic:catalogue, P0
    milestone: M2 · Acheteur : Catalogue & Panier
    figma: 11:4058

    **En tant que** … **je veux** … **afin de** …
    (corps libre jusqu'au prochain ### )

Les tâches techniques suivent le même format avec un identifiant API-XXX-000 ;
elles reçoivent le label type:tech au lieu de type:user-story.

Idempotent : une issue est reconnue par son identifiant (US-XXX-000 ou API-XXX-000) en début de titre.
Les labels et milestones manquants sont créés.
"""
import argparse, json, pathlib, re, subprocess, sys

REPO = "gestionsmartegy-create/Bazila"
FIGMA = "https://www.figma.com/design/R1lxA9BI1m6IHVpzjzS5UN/BAZILA-APP--Copy-?node-id="
ROOT = pathlib.Path(__file__).resolve().parent.parent
LABEL_COLORS = {"role:": "1D76DB", "epic:": "5319E7", "type:": "0E8A16", "P0": "B60205", "P1": "D93F0B", "P2": "FBCA04"}

def gh(*args, input=None):
    r = subprocess.run(["gh", *args], capture_output=True, text=True, input=input)
    if r.returncode != 0:
        raise SystemExit(f"gh {' '.join(args)} failed:\n{r.stderr}")
    return r.stdout

ID = r"(?:US|API)-[A-Z]+-\d{3}"

def parse(path):
    text = path.read_text(encoding="utf-8")
    fm = re.search(r"<!--\s*figma-file:\s*([0-9A-Za-z]+)\s*-->", text)
    figma_base = f"https://www.figma.com/design/{fm.group(1)}/?node-id=" if fm else FIGMA
    stories = []
    for m in re.finditer(rf"^### ({ID}) · (.+?)\n(.*?)(?=^### |\Z)", text, re.M | re.S):
        uid, title, body = m.group(1), m.group(2).strip(), m.group(3)
        meta = dict(re.findall(r"^(labels|milestone|figma):\s*(.+)$", body, re.M))
        body = re.sub(r"^(labels|milestone|figma):.*\n?", "", body, flags=re.M).strip()
        labels = [l.strip() for l in meta.get("labels", "").split(",") if l.strip()] + ["type:tech" if uid.startswith("API-") else "type:user-story"]
        figma = meta.get("figma", "").strip()
        figma_md = "\n".join(f"- Écran Figma : [{n}]({figma_base}{n.replace(':', '-')})" for n in re.split(r"[ ,]+", figma) if n)
        full = f"{body}\n\n{figma_md}\n\n---\n_Source : `{path.relative_to(ROOT)}` · {uid}. Modifier le markdown puis relancer `scripts/sync_issues.py`._"
        stories.append(dict(uid=uid, title=f"{uid} · {title}", body=full, labels=labels, milestone=meta.get("milestone", "").strip()))
    return stories

def ensure_labels(labels, dry):
    existing = {l["name"] for l in json.loads(gh("label", "list", "-R", REPO, "--limit", "200", "--json", "name"))}
    for l in sorted(set(labels) - existing):
        color = next((c for k, c in LABEL_COLORS.items() if l.startswith(k)), "EDEDED")
        print(f"  + label {l}")
        if not dry:
            gh("label", "create", l, "-R", REPO, "--color", color)

def ensure_milestones(names, dry):
    existing = {m["title"]: m["number"] for m in json.loads(gh("api", f"repos/{REPO}/milestones?state=all&per_page=100"))}
    for n in sorted(set(names) - set(existing)):
        print(f"  + milestone {n}")
        if not dry:
            out = gh("api", f"repos/{REPO}/milestones", "-f", f"title={n}")
            existing[n] = json.loads(out)["number"]
    return existing

def existing_issues():
    out = gh("issue", "list", "-R", REPO, "--state", "all", "--limit", "500", "--json", "number,title")
    return {re.match(rf"({ID})", i["title"]).group(1): i for i in json.loads(out) if re.match(ID, i["title"])}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="*")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    files = [pathlib.Path(f).resolve() for f in a.files] or sorted((ROOT / "docs/user-stories").glob("*.md"))
    stories = [s for f in files if f.name != "README.md" for s in parse(f)]
    print(f"{len(stories)} stories et tâches dans {len(files)} fichier(s)")
    ensure_labels({l for s in stories for l in s["labels"]}, a.dry_run)
    ensure_milestones({s["milestone"] for s in stories if s["milestone"]}, a.dry_run)
    current = existing_issues()
    created = updated = 0
    for s in stories:
        args = ["-R", REPO, "--title", s["title"], "--body", s["body"]]
        if s["uid"] in current:
            n = current[s["uid"]]["number"]
            print(f"  ~ #{n} {s['title']}")
            if not a.dry_run:
                gh("issue", "edit", str(n), *args, "--add-label", ",".join(s["labels"]), *(["--milestone", s["milestone"]] if s["milestone"] else []))
            updated += 1
        else:
            print(f"  + {s['title']}")
            if not a.dry_run:
                gh("issue", "create", *args, "--label", ",".join(s["labels"]), *(["--milestone", s["milestone"]] if s["milestone"] else []))
            created += 1
    print(f"créées : {created} · mises à jour : {updated}{' (dry-run)' if a.dry_run else ''}")

if __name__ == "__main__":
    main()

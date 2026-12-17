"""ML layer: preprocessing pipelines, imbalance handling, hyperparameter tuning, threshold tuning,
evaluation, explainability, model registry and inference."""
import warnings; warnings.filterwarnings("ignore")
import json, os, time, shutil, datetime as dt
import numpy as np, pandas as pd, joblib
from scipy.stats import loguniform
from sklearn.model_selection import train_test_split, StratifiedKFold, RandomizedSearchCV
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.svm import SVC
from sklearn.inspection import permutation_importance
from sklearn.metrics import (accuracy_score, precision_score, recall_score, f1_score, fbeta_score, roc_auc_score,
                             roc_curve, confusion_matrix, classification_report)

BASE = os.path.dirname(os.path.abspath(__file__))
DATA, STATE = os.path.join(BASE, "data", "current.csv"), os.path.join(BASE, "data", "state.json")
MODEL_DIR = os.path.join(BASE, "models")
META, EVAL, REG = (os.path.join(MODEL_DIR, f) for f in ("meta.json", "eval.json", "registry.json"))
TARGET_HINTS = ["defects", "defect", "defective", "bug", "bugs", "label", "class", "problems", "fault", "faulty"]
NAME_HINTS = ["module", "module_name", "name", "file", "filename", "id"]
LOW, HIGH = 0.35, 0.65
IMBALANCE = {"none": "No handling", "class_weight": "Class weights", "oversample": "Random oversampling"}


# ---------- data ----------
def to_binary(s):
    if s.dtype == bool: return s.astype(int)
    if pd.api.types.is_numeric_dtype(s): return (s.fillna(0) > 0).astype(int)
    return s.astype(str).str.strip().str.lower().isin({"true", "yes", "y", "1", "t", "defective", "buggy", "faulty", "bug"}).astype(int)


def detect_target(df):
    low = {c.lower().strip(): c for c in df.columns}
    for h in TARGET_HINTS:
        if h in low: return low[h]
    return df.columns[-1]


def get_state(): return json.load(open(STATE)) if os.path.exists(STATE) else {}
def save_state(**kw): s = get_state(); s.update(kw); json.dump(s, open(STATE, "w"))
def read_csv(src): return pd.read_csv(src, na_values=["?", "NA", "N/A", ""])


def load_dataset():
    df = read_csv(DATA); t = get_state().get("target")
    if t not in df.columns: t = detect_target(df); save_state(target=t)
    return df, t


def prepare(df, target):
    y = to_binary(df[target])
    X = df.drop(columns=[target]).apply(pd.to_numeric, errors="coerce")
    return X.loc[:, X.notna().any() & (X.nunique() > 1)], y


def module_labels(df):
    low = {c.lower().strip(): c for c in df.columns}
    for h in NAME_HINTS:
        if h in low and not pd.api.types.is_float_dtype(df[low[h]]): return df[low[h]].astype(str).tolist()
    return [f"Module {i + 1}" for i in range(len(df))]


def risk_level(p): return "high" if p >= HIGH else "medium" if p >= LOW else "low"


ADVICE = {"low": "Keep to the normal review cycle. Existing unit tests are likely enough.",
          "medium": "Add targeted tests for the most complex branches and get one peer review before release.",
          "high": "Prioritise this module: run a focused code review, add regression and boundary tests, and consider splitting it into smaller units."}


# ---------- models ----------
MODELS = {
    "Logistic Regression": lambda p, cw: LogisticRegression(max_iter=3000, class_weight=cw),
    "Decision Tree": lambda p, cw: DecisionTreeClassifier(max_depth=6, min_samples_leaf=5, class_weight=cw, random_state=42),
    "Random Forest": lambda p, cw: RandomForestClassifier(n_estimators=300, min_samples_leaf=2, n_jobs=-1, random_state=42,
                                                         class_weight="balanced_subsample" if cw else None),
    "Support Vector Machine": lambda p, cw: SVC(kernel="rbf", probability=p, class_weight=cw, random_state=42),
}
GRIDS = {
    "Logistic Regression": {"clf__C": loguniform(1e-2, 1e2)},
    "Decision Tree": {"clf__max_depth": [3, 4, 5, 6, 8, 10], "clf__min_samples_leaf": [1, 3, 5, 10, 20], "clf__criterion": ["gini", "entropy"]},
    "Random Forest": {"clf__n_estimators": [100, 200, 300], "clf__max_depth": [4, 6, 8, 12, None],
                      "clf__min_samples_leaf": [1, 2, 5, 10], "clf__max_features": ["sqrt", "log2", 0.5]},
    "Support Vector Machine": {"clf__C": loguniform(1e-1, 1e2), "clf__gamma": ["scale", 0.01, 0.1]},
}
slug = lambda n: n.lower().replace(" ", "_")


def build(name, prob=True, mode="class_weight"):
    cw = "balanced" if mode == "class_weight" else None
    return Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler()), ("clf", MODELS[name](prob, cw))])


def oversample(X, y, seed=42):
    """Random oversampling of the minority class. Only ever applied to training data."""
    minority = 1 if y.sum() < len(y) - y.sum() else 0
    small = X[y == minority]; big = X[y != minority]
    up = small.sample(n=len(big), replace=True, random_state=seed)
    Xn = pd.concat([big, up]).reset_index(drop=True)
    yn = pd.Series([1 - minority] * len(big) + [minority] * len(up))
    idx = np.random.default_rng(seed).permutation(len(Xn))
    return Xn.iloc[idx].reset_index(drop=True), yn.iloc[idx].reset_index(drop=True)


def cv_f1(name, X, y, mode, params, folds):
    """Cross-validated F1. Oversampling happens inside each fold, so validation folds stay untouched."""
    out = []
    for a, b in folds.split(X, y):
        Xa, ya = X.iloc[a], y.iloc[a]
        if mode == "oversample": Xa, ya = oversample(Xa, ya)
        m = build(name, False, mode).set_params(**params).fit(Xa, ya)
        out.append(f1_score(y.iloc[b], m.predict(X.iloc[b]), zero_division=0))
    return np.array(out)


def best_threshold(y, p, beta=2.0):
    """Threshold that maximises F-beta (beta=2 weights recall twice as much as precision)."""
    grid = np.linspace(0.05, 0.95, 91)
    return float(grid[int(np.argmax([fbeta_score(y, (p >= t).astype(int), beta=beta, zero_division=0) for t in grid]))])


def metrics_at(y, p, t):
    pred = (np.asarray(p) >= t).astype(int)
    return {"threshold": float(t), "accuracy": accuracy_score(y, pred), "precision": precision_score(y, pred, zero_division=0),
            "recall": recall_score(y, pred, zero_division=0), "f1": f1_score(y, pred, zero_division=0),
            "cm": confusion_matrix(y, pred, labels=[0, 1]).tolist()}


def importance(pipe, Xte, yte, feats):
    clf = pipe.named_steps["clf"]
    if hasattr(clf, "feature_importances_"): v = clf.feature_importances_
    elif hasattr(clf, "coef_"): v = np.abs(clf.coef_[0]); v = v / v.sum()
    else:
        idx = np.random.default_rng(0).choice(len(Xte), min(len(Xte), 600), replace=False)
        r = permutation_importance(pipe, Xte.iloc[idx], yte.iloc[idx], scoring="f1", n_repeats=2, random_state=0)
        v = np.clip(r.importances_mean, 0, None); v = v / v.sum() if v.sum() else v
    return [{"feature": f, "value": float(x)} for f, x in sorted(zip(feats, v), key=lambda t: -t[1])[:12]]


def clean_params(p): return {k: (v.item() if hasattr(v, "item") else v) for k, v in p.items()}


def train(test_size=0.2, cv=5, imbalance="class_weight", tune=False, n_iter=10, progress=None):
    mode = imbalance if imbalance in IMBALANCE else "class_weight"
    df, target = load_dataset(); X, y = prepare(df, target)
    if y.nunique() < 2: raise ValueError("The target column has only one class. Pick a different target column.")
    if len(X.columns) < 2: raise ValueError("At least two numeric metric columns are needed.")
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=test_size, stratify=y, random_state=42)
    Xf, Xv, yf, yv = train_test_split(Xtr, ytr, test_size=0.2, stratify=ytr, random_state=1)
    folds = StratifiedKFold(n_splits=cv, shuffle=True, random_state=42)
    feats, results, evals = list(X.columns), {}, {}
    os.makedirs(MODEL_DIR, exist_ok=True)
    for name in MODELS:
        t0 = time.time(); params = {}
        if progress: progress(name)
        if tune:
            s = RandomizedSearchCV(build(name, False, mode), GRIDS[name], n_iter=n_iter, scoring="f1", cv=3, random_state=42, n_jobs=1).fit(Xtr, ytr)
            params = s.best_params_
        # 1) pick the decision threshold on a validation split carved out of the training data
        Xa, ya = oversample(Xf, yf) if mode == "oversample" else (Xf, yf)
        thr = best_threshold(yv, build(name, True, mode).set_params(**params).fit(Xa, ya).predict_proba(Xv)[:, 1])
        # 2) fit the final model on all training data, evaluate once on the untouched test set
        Xa, ya = oversample(Xtr, ytr) if mode == "oversample" else (Xtr, ytr)
        pipe = build(name, True, mode).set_params(**params).fit(Xa, ya)
        proba = pipe.predict_proba(Xte)[:, 1]
        base = metrics_at(yte, proba, 0.5); tuned = metrics_at(yte, proba, thr)
        fpr, tpr, _ = roc_curve(yte, proba); keep = np.unique(np.linspace(0, len(fpr) - 1, 80).astype(int))
        sc = cv_f1(name, Xtr, ytr, mode, params, folds)
        results[name] = {**base, "roc_auc": roc_auc_score(yte, proba), "cv_f1_mean": sc.mean(), "cv_f1_std": sc.std(),
                         "roc": {"fpr": fpr[keep].tolist(), "tpr": tpr[keep].tolist()}, "tuned": tuned, "threshold": thr,
                         "report": classification_report(yte, (proba >= 0.5).astype(int), output_dict=True, zero_division=0),
                         "importance": importance(pipe, Xte, yte, feats), "params": clean_params(params), "seconds": round(time.time() - t0, 1)}
        evals[name] = {"y": yte.tolist(), "p": [round(float(v), 4) for v in proba]}
        joblib.dump(pipe, os.path.join(MODEL_DIR, slug(name) + ".joblib"))
    best = max(results, key=lambda n: (results[n]["f1"], results[n]["recall"]))
    meta = {"trained_at": dt.datetime.now().isoformat(timespec="seconds"), "target": target, "features": feats,
            "medians": X.median().to_dict(), "best": best, "test_size": test_size, "cv": cv, "imbalance": mode, "tuned": bool(tune),
            "n_train": len(Xtr), "n_test": len(Xte), "positives": int(y.sum()), "total": len(y), "results": results,
            "source": get_state().get("source", "upload")}
    register(meta, evals)
    return meta


# ---------- registry ----------
def register(meta, evals):
    rid = dt.datetime.now().strftime("%Y%m%d-%H%M%S-%f")[:-3]; meta["run_id"] = rid
    json.dump(meta, open(META, "w"), default=float); json.dump(evals, open(EVAL, "w"))
    d = os.path.join(MODEL_DIR, "runs", rid); os.makedirs(d, exist_ok=True)
    for f in os.listdir(MODEL_DIR):
        if f.endswith((".joblib", ".json")) and f != "registry.json": shutil.copy(os.path.join(MODEL_DIR, f), d)
    reg = json.load(open(REG)) if os.path.exists(REG) else []
    reg.insert(0, {"id": rid, "trained_at": meta["trained_at"], "source": meta["source"], "imbalance": meta["imbalance"],
                   "tuned": meta["tuned"], "best": meta["best"], "n_train": meta["n_train"],
                   "scores": {n: {k: r[k] for k in ("f1", "recall", "roc_auc")} for n, r in meta["results"].items()}})
    json.dump(reg, open(REG, "w"), default=float)


def registry(): return json.load(open(REG)) if os.path.exists(REG) else []


def activate(rid):
    d = os.path.join(MODEL_DIR, "runs", os.path.basename(rid))
    if not os.path.isdir(d): raise ValueError("Unknown run.")
    for f in os.listdir(d): shutil.copy(os.path.join(d, f), MODEL_DIR)


def load_meta(): return json.load(open(META)) if os.path.exists(META) else None
def load_model(name): return joblib.load(os.path.join(MODEL_DIR, slug(name) + ".joblib"))
def frame(df, feats): return df.reindex(columns=feats).apply(pd.to_numeric, errors="coerce")


def threshold_curve(name, t):
    ev = json.load(open(EVAL))[name]; y, p = np.array(ev["y"]), np.array(ev["p"])
    sweep = [(round(x, 2), metrics_at(y, p, x)) for x in np.linspace(0.05, 0.95, 46)]
    return {"at": metrics_at(y, p, t), "sweep": {"t": [s[0] for s in sweep], **{k: [s[1][k] for s in sweep] for k in ("precision", "recall", "f1")}}}


# ---------- inference & explainability ----------
def explain(meta, inputs, name, top=8):
    """Model-agnostic local explanation: how much does the risk fall if one metric is set to the dataset median?"""
    feats = meta["features"]; base = {f: inputs.get(f) for f in feats}
    rows = [base] + [{**base, f: meta["medians"][f]} for f in feats]
    p = load_model(name).predict_proba(pd.DataFrame(rows).apply(pd.to_numeric, errors="coerce"))[:, 1]
    eff = [{"feature": f, "effect": float(p[0] - p[i + 1]), "value": inputs.get(f), "median": meta["medians"][f]} for i, f in enumerate(feats)]
    return sorted(eff, key=lambda e: -abs(e["effect"]))[:top]


def predict(meta, inputs, model_name=None):
    name = model_name if model_name in MODELS else meta["best"]
    row = pd.DataFrame([{f: inputs.get(f) for f in meta["features"]}]).apply(pd.to_numeric, errors="coerce")
    p = float(load_model(name).predict_proba(row)[0, 1]); lvl = risk_level(p); thr = meta["results"][name]["threshold"]
    return {"model": name, "probability": p, "label": int(p >= thr), "threshold": thr, "risk": lvl, "advice": ADVICE[lvl],
            "drivers": explain(meta, inputs, name)}


def predict_batch(meta, df, model_name=None):
    name = model_name if model_name in MODELS else meta["best"]
    p = load_model(name).predict_proba(frame(df, meta["features"]))[:, 1]
    return p, (p >= meta["results"][name]["threshold"]).astype(int)

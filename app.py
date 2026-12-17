"""DefectIQ backend (Flask). Run:  python app.py  ->  http://127.0.0.1:5000"""
import io, json, os, sqlite3, datetime as dt
import numpy as np, pandas as pd
from flask import Flask, jsonify, request, Response, send_from_directory
from flask.json.provider import DefaultJSONProvider
import ml, generate_sample_data

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "defectiq.db")


class Provider(DefaultJSONProvider):
    @staticmethod
    def default(o):
        if isinstance(o, np.integer): return int(o)
        if isinstance(o, np.floating): return None if np.isnan(o) else float(o)
        if isinstance(o, np.ndarray): return o.tolist()
        return DefaultJSONProvider.default(o)


app = Flask(__name__, static_folder="static", static_url_path="")
app.json = Provider(app)


def db():
    c = sqlite3.connect(DB); c.row_factory = sqlite3.Row
    c.execute("""CREATE TABLE IF NOT EXISTS predictions(id INTEGER PRIMARY KEY AUTOINCREMENT, module_name TEXT,
                 created_at TEXT, model TEXT, label INTEGER, probability REAL, risk TEXT, inputs TEXT)""")
    return c


def fail(msg, code=400):
    return jsonify(error=msg), code


@app.errorhandler(Exception)
def on_error(e):
    code = getattr(e, "code", 500)
    return fail(str(e), code if isinstance(code, int) else 500)


@app.get("/")
def home():
    return send_from_directory("static", "index.html")


# ---------- dataset ----------
@app.get("/api/dataset")
def dataset():
    df, t = ml.load_dataset()
    y = ml.to_binary(df[t])
    cols = [{"name": c, "dtype": str(df[c].dtype), "missing": int(df[c].isna().sum()),
             "missing_pct": float(df[c].isna().mean()), "unique": int(df[c].nunique())} for c in df.columns]
    prev = df.head(15).astype(object).where(df.head(15).notna(), None)
    return jsonify(rows=len(df), cols=len(df.columns), duplicates=int(df.duplicated().sum()),
                   missing_total=int(df.isna().sum().sum()), memory_kb=round(df.memory_usage(deep=True).sum() / 1024, 1),
                   target=t, columns=cols, columns_all=list(df.columns), defective=int(y.sum()), clean=int((1 - y).sum()),
                   preview=prev.to_dict("records"), source=ml.get_state().get("source", "upload"))


@app.post("/api/dataset/upload")
def upload():
    f = request.files.get("file")
    if not f or not f.filename.lower().endswith(".csv"):
        return fail("Choose a .csv file.")
    df = ml.read_csv(f)
    if len(df) < 30 or len(df.columns) < 3:
        return fail("The file needs at least 30 rows and 3 columns.")
    df.to_csv(ml.DATA, index=False)
    ml.save_state(target=ml.detect_target(df), source=f.filename)
    if os.path.exists(ml.META): os.remove(ml.META)
    return jsonify(ok=True)


@app.post("/api/dataset/sample")
def sample():
    generate_sample_data.write_sample()
    if os.path.exists(ml.META): os.remove(ml.META)
    return jsonify(ok=True)


@app.post("/api/dataset/target")
def set_target():
    t = (request.json or {}).get("target")
    df = ml.read_csv(ml.DATA)
    if t not in df.columns: return fail("Unknown column.")
    ml.save_state(target=t)
    if os.path.exists(ml.META): os.remove(ml.META)
    return jsonify(ok=True)


@app.post("/api/dataset/clean")
def clean():
    df, t = ml.load_dataset()
    before = len(df)
    df = df.drop_duplicates()
    num = df.select_dtypes("number").columns.difference([t])
    df[num] = df[num].fillna(df[num].median())
    df.to_csv(ml.DATA, index=False)
    if os.path.exists(ml.META): os.remove(ml.META)
    return jsonify(removed=before - len(df))


@app.get("/api/dataset/download")
def download_dataset():
    return Response(open(ml.DATA, "rb").read(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=defectiq_dataset.csv"})


# ---------- dashboard ----------
_cache = {}


def scores():
    df, t = ml.load_dataset(); meta = ml.load_meta()
    if not meta or meta["target"] != t: return df, t, meta, None
    key = (os.path.getmtime(ml.DATA), meta["trained_at"])
    if key not in _cache:
        _cache.clear()
        _cache[key] = ml.load_model(meta["best"]).predict_proba(ml.frame(df, meta["features"]))[:, 1]
    return df, t, meta, _cache[key]


@app.get("/api/dashboard")
def dashboard():
    df, t, meta, p = scores()
    y = ml.to_binary(df[t]).to_numpy(); names = ml.module_labels(df); n = len(df)
    idx = np.unique(np.linspace(0, n - 1, min(n, 480)).astype(int))
    out = dict(trained=p is not None, total=n, defective=int(y.sum()), clean=int(n - y.sum()),
               defect_pct=float(y.mean()), target=t,
               cells=[[names[i], None if p is None else float(p[i]), int(y[i])] for i in idx])
    if p is not None:
        lv = np.array([ml.risk_level(v) for v in p])
        out.update(risk_counts={k: int((lv == k).sum()) for k in ("low", "medium", "high")}, high_risk=int((lv == "high").sum()),
                   best=meta["best"], best_f1=meta["results"][meta["best"]]["f1"],
                   top=[{"name": names[i], "p": float(p[i]), "y": int(y[i])} for i in np.argsort(-p)[:8]])
    return jsonify(out)


# ---------- EDA ----------
@app.get("/api/eda")
def eda():
    df, t = ml.load_dataset(); X, y = ml.prepare(df, t)
    corr_t = X.corrwith(y).abs().sort_values(ascending=False)
    feats = list(corr_t.index)
    feat = request.args.get("feature")
    if feat not in X.columns: feat = feats[0]
    top = feats[:10]
    c = pd.concat([X[top], y.rename("defect")], axis=1).corr().fillna(0).round(2)
    s = X[feat].dropna(); hi = s.quantile(0.99)
    edges = np.histogram_bin_edges(s.clip(upper=hi), bins=20)
    h0 = np.histogram(X.loc[y == 0, feat].dropna().clip(upper=hi), edges)[0]
    h1 = np.histogram(X.loc[y == 1, feat].dropna().clip(upper=hi), edges)[0]
    rate = []
    try:
        q = pd.qcut(X[feat].rank(method="first"), 5, labels=False)
        for k in range(5):
            m = q == k
            rate.append({"range": f"{X.loc[m, feat].min():.4g} – {X.loc[m, feat].max():.4g}", "rate": float(y[m].mean())})
    except Exception:
        pass
    q1, q3 = X.quantile(0.25), X.quantile(0.75); iqr = q3 - q1
    out = ((X < q1 - 1.5 * iqr) | (X > q3 + 1.5 * iqr)).sum()
    outl = [{"feature": f, "count": int(out[f]), "pct": float(out[f] / len(X))} for f in out.sort_values(ascending=False).index[:12]]
    return jsonify(features=list(X.columns), feature=feat, counts=[int((y == 0).sum()), int((y == 1).sum())],
                   corr={"labels": list(c.columns), "matrix": c.values.tolist()},
                   hist={"edges": [float(e) for e in edges], "clean": h0, "defective": h1}, rate=rate, outliers=outl,
                   means={"labels": top[:6], "clean": [float(X.loc[y == 0, f].mean()) for f in top[:6]],
                          "defective": [float(X.loc[y == 1, f].mean()) for f in top[:6]]})


# ---------- training & performance ----------
@app.post("/api/train")
def train():
    b = request.json or {}
    ts = min(max(float(b.get("test_size", 0.2)), 0.1), 0.5)
    return jsonify(ml.train(ts, imbalance=b.get("imbalance", "class_weight"), tune=bool(b.get("tune")), n_iter=8))


@app.get("/api/models")
def models():
    meta = ml.load_meta()
    return jsonify(meta or {"trained": False})


@app.get("/api/schema")
def schema():
    meta = ml.load_meta()
    if not meta: return jsonify(trained=False)
    return jsonify(trained=True, features=meta["features"], medians=meta["medians"], best=meta["best"], active_run=meta["run_id"],
                   models=list(ml.MODELS), best_f1=meta["results"][meta["best"]]["f1"])


@app.get("/api/registry")
def registry():
    meta = ml.load_meta()
    return jsonify(runs=ml.registry(), active=meta and meta["run_id"])


@app.post("/api/registry/activate")
def activate():
    ml.activate((request.json or {}).get("id", "")); _cache.clear()
    return jsonify(ok=True)


@app.get("/api/threshold")
def threshold():
    meta = ml.load_meta()
    if not meta: return fail("Train the models first.")
    name = request.args.get("model", meta["best"])
    t = float(request.args.get("t", meta["results"][name]["threshold"]))
    return jsonify({**ml.threshold_curve(name, t), "recommended": meta["results"][name]["threshold"]})


_batch = {}


@app.post("/api/batch")
def batch():
    meta = ml.load_meta()
    if not meta: return fail("Train the models first.")
    f = request.files.get("file")
    if not f or not f.filename.lower().endswith(".csv"): return fail("Choose a .csv file.")
    df = ml.read_csv(f)
    miss = [c for c in meta["features"] if c not in df.columns]
    if len(miss) == len(meta["features"]): return fail("None of the trained metric columns were found. Expected: " + ", ".join(meta["features"][:6]) + "…")
    p, lab = ml.predict_batch(meta, df, request.form.get("model"))
    out = df.copy(); out["risk_probability"] = p.round(4); out["risk_level"] = [ml.risk_level(v) for v in p]; out["predicted_defective"] = lab
    _batch["csv"] = out.sort_values("risk_probability", ascending=False).to_csv(index=False)
    names = ml.module_labels(df); order = np.argsort(-p)[:50]
    lv = out["risk_level"].value_counts()
    return jsonify(total=len(df), missing=miss, counts={k: int(lv.get(k, 0)) for k in ("low", "medium", "high")},
                   rows=[{"name": names[i], "p": float(p[i]), "risk": ml.risk_level(p[i]), "label": int(lab[i])} for i in order])


@app.get("/api/batch/download")
def batch_download():
    return Response(_batch.get("csv", ""), mimetype="text/csv", headers={"Content-Disposition": "attachment; filename=defectiq_batch_scores.csv"})


# ---------- prediction & history ----------
@app.post("/api/predict")
def predict():
    meta = ml.load_meta()
    if not meta: return fail("Train the models first.")
    b = request.json or {}
    inputs = {}
    for f in meta["features"]:
        v = b.get("inputs", {}).get(f)
        try: inputs[f] = float(v) if v not in (None, "") else None
        except ValueError: return fail(f"'{f}' must be a number.")
    r = ml.predict(meta, inputs, b.get("model"))
    name = (b.get("module_name") or "Untitled module").strip()[:80]
    with db() as c:
        c.execute("INSERT INTO predictions(module_name,created_at,model,label,probability,risk,inputs) VALUES(?,?,?,?,?,?,?)",
                  (name, dt.datetime.now().isoformat(timespec="seconds"), r["model"], r["label"], r["probability"], r["risk"], json.dumps(inputs)))
    return jsonify(r)


def query_history():
    q, risk = request.args.get("q", "").strip(), request.args.get("risk", "")
    sql, args = "SELECT * FROM predictions WHERE 1=1", []
    if q: sql += " AND module_name LIKE ?"; args.append(f"%{q}%")
    if risk in ("low", "medium", "high"): sql += " AND risk=?"; args.append(risk)
    return [dict(r) for r in db().execute(sql + " ORDER BY id DESC", args)]


@app.get("/api/history")
def history():
    rows = query_history()
    for r in rows: r["inputs"] = json.loads(r["inputs"])
    return jsonify(rows=rows)


@app.get("/api/history.csv")
def history_csv():
    rows = query_history()
    df = pd.DataFrame([{**{k: r[k] for k in ("module_name", "created_at", "model", "label", "probability", "risk")},
                        **json.loads(r["inputs"])} for r in rows])
    return Response(df.to_csv(index=False), mimetype="text/csv", headers={"Content-Disposition": "attachment; filename=defectiq_predictions.csv"})


@app.delete("/api/history")
def clear_history():
    with db() as c: c.execute("DELETE FROM predictions")
    return jsonify(ok=True)


if __name__ == "__main__":
    os.makedirs(os.path.join(BASE, "data"), exist_ok=True)
    if not os.path.exists(ml.DATA): generate_sample_data.write_sample()
    app.run(debug=False, port=5000)

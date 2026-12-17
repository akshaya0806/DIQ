"""Creates a realistic synthetic software-metrics dataset so the app runs out of the box.
Replace it with a real NASA/PROMISE CSV (CM1, KC1, PC1, JM1) from the Dataset Management page."""
import json, os
import numpy as np, pandas as pd

BASE = os.path.dirname(os.path.abspath(__file__))
PARTS = ["Login", "Payment", "Search", "Cart", "Orders", "Catalog", "Profile", "Checkout", "Inventory", "Shipping", "Reviews", "Coupons"]


def make(n=1200, seed=7):
    rng = np.random.default_rng(seed)
    loc = rng.lognormal(5.2, 0.9, n).astype(int) + 10
    cc = np.clip((loc / 22 + rng.gamma(2, 2.2, n)).astype(int), 1, None)
    funcs = np.clip((loc / 35 + rng.poisson(3, n)).astype(int), 1, None)
    changes = rng.poisson(np.clip(loc / 60, 1, 40)) + rng.poisson(2, n)
    devs = np.clip(rng.poisson(1 + changes / 9, n), 1, 14)
    churn = (changes * rng.lognormal(3.2, 0.7, n)).astype(int)
    prev = rng.poisson(np.clip(cc / 14 + changes / 18, 0.05, 6))
    z = lambda a: (a - a.mean()) / a.std()
    score = 0.55 * z(np.log(loc)) + 0.7 * z(np.log1p(cc)) + 0.5 * z(np.log1p(churn)) + 0.45 * z(devs) + 0.9 * z(prev) - 2.15
    p = 1 / (1 + np.exp(-(score + rng.normal(0, 0.8, n))))
    y = (rng.random(n) < p).astype(int)
    names = [f"{PARTS[i % len(PARTS)]}-{i // len(PARTS) + 1:03d}" for i in range(n)]
    return pd.DataFrame({"module": names, "loc": loc, "cyclomatic_complexity": cc, "num_functions": funcs,
                         "code_changes": changes, "num_developers": devs, "code_churn": churn,
                         "previous_defects": prev, "defective": y})


def write_sample():
    os.makedirs(os.path.join(BASE, "data"), exist_ok=True)
    make().to_csv(os.path.join(BASE, "data", "current.csv"), index=False)
    json.dump({"target": "defective", "source": "sample"}, open(os.path.join(BASE, "data", "state.json"), "w"))


if __name__ == "__main__":
    write_sample()
    print("Sample dataset written to data/current.csv")

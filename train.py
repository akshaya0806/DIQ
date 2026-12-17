"""Command-line training:  python train.py --imbalance oversample --tune"""
import argparse, ml, generate_sample_data, os

ap = argparse.ArgumentParser(description="Train and compare the four DefectIQ models")
ap.add_argument("--test-size", type=float, default=0.2)
ap.add_argument("--imbalance", choices=list(ml.IMBALANCE), default="class_weight")
ap.add_argument("--tune", action="store_true", help="randomised hyperparameter search")
ap.add_argument("--iters", type=int, default=10)
a = ap.parse_args()
if not os.path.exists(ml.DATA): generate_sample_data.write_sample()
m = ml.train(a.test_size, imbalance=a.imbalance, tune=a.tune, n_iter=a.iters, progress=lambda n: print("Training", n, "..."))
print(f"\nRun {m['run_id']}  imbalance={m['imbalance']}  tuned={m['tuned']}")
for n, r in m["results"].items():
    print(f"{'*' if n == m['best'] else ' '} {n:24s} F1={r['f1']:.3f} recall={r['recall']:.3f} AUC={r['roc_auc']:.3f} | tuned-threshold {r['threshold']:.2f}: recall={r['tuned']['recall']:.3f}")

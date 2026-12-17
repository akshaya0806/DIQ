# DefectIQ — AI Software Bug Prediction

Flask backend + scikit-learn ML + SQLite + a custom dashboard frontend. Predicts which software modules are most likely to contain defects.

## Run in VS Code
1. Open this folder in VS Code (File > Open Folder).
2. Open a terminal (Ctrl+`) and create an environment:
   - Windows: `python -m venv .venv` then `.venv\Scripts\activate`
   - macOS/Linux: `python3 -m venv .venv` then `source .venv/bin/activate`
3. Install packages: `pip install -r requirements.txt`
4. Start the app: `python app.py`
5. Open http://127.0.0.1:5000 in your browser (internet needed for fonts and Chart.js).

A sample dataset is created on first run. Go to **Model Training** and click **Train**, then explore the other pages.

## Use a real dataset (NASA / PROMISE)
Download a CSV such as CM1, KC1, PC1 or JM1 from Kaggle (search "NASA software defect prediction"), then upload it on **Dataset Management**. The defect column is auto-detected (defects, defective, label, problems...). Change it from the dropdown if needed, then retrain.

## ML features
- Imbalance handling: none, class weights, or random oversampling (applied inside each CV fold, never to test data)
- Randomised hyperparameter search per model (tick "Tune hyperparameters")
- Recall-focused threshold tuning on a validation split, plus a live Threshold Lab
- Local explanations for every prediction (effect of each metric vs the dataset median)
- Experiment registry: every run is versioned in `models/runs/`, and any run can be re-activated
- Batch scoring of a CSV with a ranked, downloadable result
- Command line: `python train.py --imbalance oversample --tune`

## Structure
- `train.py` command-line training
- `app.py` Flask API + SQLite history
- `ml.py` preprocessing, training, evaluation, prediction
- `generate_sample_data.py` synthetic dataset
- `static/` frontend (index.html, style.css, app.js)
- `data/`, `models/` created at runtime (dataset, trained .joblib files, metrics)

# Simulated onion market

The standard seed command loads 730 days of reproducible onion data for Faridpur Sadar, Pabna Sadar and Rajbari Sadar. It includes 60 simulated farmers, 12 simulated buyers, thousands of confirmed lots, and farm-gate, wholesale and retail prices. Fixture accounts use reserved non-phone identifiers. The separate interactive demo accounts come from the existing development seed.

From the repository root:

```sh
cd backend
python -m app.seed
```

The command requires `APP_ENV=development`. To call the wrapper from the repository root, use `PYTHONPATH=backend python data/synthetic/seed.py`. The first run anchors the relative dates to that day's Dhaka date and runs Radar. Reruns preserve the first batch and existing account credentials. For a repeatable run on another date, use a fresh development database. The generator uses a fixed random seed and a broad seasonal profile informed by BARC's published DAM monthly series. All generated prices and lots carry simulation labels.

The fixture contains a Faridpur storage lot purchased 105 days ago with stock remaining, five days of depressed Pabna farm-gate prices, and a Rajbari lot with stock remaining 12 days beyond its declared release date. The storage-age baseline is a simulation placeholder.

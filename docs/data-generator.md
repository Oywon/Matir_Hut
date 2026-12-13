# Simulated onion market generator

The backend uses seed **2026**. Given the same Dhaka **as-of** day, it produces the same price inputs, transaction IDs, lot IDs, release history and ground-truth labels. Audit recording time and credential hashes reflect the actual seed run. The fixture source identifies simulated sales and observations; lot and case responses derive their simulation status from the originating sale.

The seed generates 730 daily observations at farm-gate, wholesale and retail levels in Faridpur, Pabna, Rajbari, Rajshahi, Natore and Kushtia. The other 58 districts receive a single-day price snapshot. The six historical markets have 20 simulated farmers each. Lot quantities range from 60 to 850 kg in routine sales. Typical fixtures declare release 9 to 18 days after sale, with actual release varying by −3 to +2 days. Prior-season released lots supply the Holding Lens.

| Ground truth | Behaviour | Expected holding review |
| --- | --- | --- |
| Planted holding (Faridpur, Pabna, Rajshahi) | One 250,000 kg lot acquires disproportionate stock share, remains for 105 days, and coincides with a widened retail-to-farm-gate ratio | Three signals, high priority |
| Honest long holding (Rajbari) | Three 80 kg storage lots aged 71–73 days, low share and routine market prices | Age alone, outside the holding queue |
| District supply shock (Natore and Kushtia) | Eight buyers per district hold 10,000 kg each for 72 days while the ratio rises | Two signals, normal priority |
| Routine trades | Historical releases and ordinary new sales | Outside the holding queue |

The holding signals use 2× the configured normal storage duration, over 25% of active district stock, and a retail-to-farm-gate ratio over 2.2. The demo sets normal storage to a 30-day placeholder. The Holding Lens uses the same upazila and prior occurrences of the same calendar quarter, with at least 20 completed releases.

Export the fixture labels for the same as-of date used to seed the database. The file is an evaluation artifact.

```sh
cd backend
python -m app.radar.synthetic --as-of 2026-12-13 --output ground-truth.json
```

The SQLite and PostgreSQL 16 runs matched the fixture labels for the holding queue.

| Simulated evaluation | SQLite | PostgreSQL 16 |
| --- | ---: | ---: |
| High-priority planted lots | 3 | 3 |
| Normal-priority supply shock lots | 16 | 16 |
| Routine or honest holdings in the priority queue | 0 | 0 |
| Precision against fixture labels | 19/19 | 19/19 |
| Recall against fixture labels | 19/19 | 19/19 |

These counts describe the generated fixture and its configured thresholds.

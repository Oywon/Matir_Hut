# Bangladesh onion Radar back-test

**Data basis:** public price series + simulated lots.

The price input is the Bangladesh Department of Agricultural Marketing monthly onion series from January 2016 to October 2020, as published in Table 8 of the Bangladesh Agricultural Research Council's *Availability and Price Volatility of Rice, Potato and Onion* (December 2020). The input preserves the source unit of taka per quintal. Replay converts it to BDT per kg. November and December 2020 have missing prices in the table and are excluded. The series describes national prices. The synthetic lots represent three pilot upazilas and carry no claim of national representativeness. [BARC report, Table 8 and discussion](https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-barc/2024/12/62e0a4dc80a3438ebb7c4d266e902308.pdf#page=102)

## Replay and score

- A spike is a target month whose retail price rose at least 40% from the preceding month. The series includes the late-2017 and late-2019 price episodes discussed in the report.
- At each month end, the price-only warning applies the spread and velocity rules to completed observations. The hybrid version also checks simulated stock age, release gaps and buyer concentration where the fixture covers the preceding 30 days. The monthly comparison is the back-test analogue of the API's rolling weekly comparison.
- A warning counts as early when it fires in the month immediately before a spike. One observation month is the lead at this cadence. The source gives monthly averages without publication timestamps, so the result does not establish a number of calendar days of advance notice.
- False-alarm rate is warnings targeting non-spike months divided by all eligible non-spike months. Thresholds are pilot settings. The replay measures the screening behavior against retail changes under these assumptions.

| Scenario | Months | Spikes warned | False warnings / non-spike months | False-alarm rate |
| --- | ---: | ---: | ---: | ---: |
| Public prices across the full replay | 56 | 2 of 7 | 9 of 49 | 18.37% |
| Public prices during the hybrid period | 22 | 2 of 5 | 5 of 17 | 29.41% |
| Public prices + simulated lots, Jan 2019–Oct 2020 targets | 22 | 2 of 5 | 5 of 17 | 29.41% |

The warnings ahead of October and November 2019 were one monthly observation early. The simulated stock inputs made no difference to the summary metrics. The replay has no real inventory event labels and cannot estimate the detection rate for unusual real-world stock behavior.

[Monthly results](results.csv) · [Summary metrics](summary.csv) · [Replay chart](warning-replay.png)

## Reproduce

Install `backend/requirements.txt` and Matplotlib, then run from the repository root.

```sh
PYTHONPATH=backend python evals/backtest/run.py
```

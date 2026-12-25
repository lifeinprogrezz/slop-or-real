# Synthetic fixtures

**These files hold no market data.** [`make_fixtures.py`](../make_fixtures.py) makes every row with a fixed seed. The ticker SYN, its mint, the prices, the quotes and the date are invented. The schema is the schema of the recorder files of [`gap_live.py`](../gap_live.py).

The recorded quotes of the project are not public. The terms of the quote API do not let us share them.

To make the files again, run `python3 -I make_fixtures.py --write` in `code/stock_gap/`. A test fails if the files differ from the output of the script.

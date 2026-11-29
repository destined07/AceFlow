"""Stable worker entrypoint: `python -m app.worker`."""

from .jobs.worker import main

if __name__ == "__main__":
    main()

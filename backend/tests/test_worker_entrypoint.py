from app import worker


def test_worker_module_entrypoint_exists() -> None:
    assert callable(worker.main)

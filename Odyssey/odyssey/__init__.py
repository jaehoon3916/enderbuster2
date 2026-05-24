def __getattr__(name):
    if name == "Odyssey":
        from .odyssey import Odyssey
        return Odyssey
    raise AttributeError(f"module 'odyssey' has no attribute {name!r}")

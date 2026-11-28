"""Validate the bounded, self-contained OOXML package before local conversion."""
import sys
from pathlib import PurePosixPath
from xml.etree import ElementTree
from zipfile import ZipFile

with ZipFile(sys.argv[1]) as archive:
    entries = archive.infolist()
    if len(entries) > 5000 or sum(e.file_size for e in entries) > 96 * 1024**2:
        raise ValueError("Package too large")
    names = archive.namelist()
    if len(set(names)) != len(names) or not {"[Content_Types].xml", "ppt/presentation.xml"}.issubset(names):
        raise ValueError("Invalid package")
    for entry in entries:
        name = entry.filename.lower()
        if (name.startswith("/") or ".." in PurePosixPath(name).parts or "\\" in name or
                "vbaproject" in name or "/embeddings/" in name or "/activex/" in name):
            raise ValueError("Unsupported content")
        if name.endswith((".xml", ".rels")):
            raw = archive.read(entry)
            if b"<!DOCTYPE" in raw.upper() or b"<!ENTITY" in raw.upper():
                raise ValueError("Unsupported XML")
            root = ElementTree.fromstring(raw)
            if name.endswith(".rels"):
                for rel in root:
                    target = rel.get("Target", "")
                    if rel.get("TargetMode", "").lower() == "external" or ":" in target or target.startswith("//"):
                        raise ValueError("External dependencies")

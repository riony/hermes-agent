"""Native image history projection regression for #120083."""

import base64

from tui_gateway import server


def test_verified_native_image_history_reconciles_without_inline_payload(tmp_path):
    image = tmp_path / "sample shot.png"
    image.write_bytes(b"image bytes")
    url = "data:image/png;base64," + base64.b64encode(image.read_bytes()).decode()
    path = str(image)
    parts = [{"type": "image_url", "image_url": {"url": url}}]
    legacy = [{"type": "text", "text": f"Caption\n\n[Image attached at: {path}]"}, *parts,
              {"type": "text", "text": "<memory-context>private recall</memory-context>"}]
    current = [{"type": "text", "text": f"Caption\n@image:`{path}`"}, *parts]
    history = [{"role": "user", "content": legacy}, {"role": "assistant", "content": "Done"},
               {"role": "user", "content": current}]

    displayed = server._history_to_messages(history)
    assert displayed == [{"role": "user", "text": f"Caption\n\n@image:`{path}`"},
                         {"role": "assistant", "text": "Done"},
                         {"role": "user", "text": f"Caption\n@image:`{path}`"}]
    assert history[0]["content"] is legacy
    assert history[2]["content"] is current


def test_flattened_screenshot_placeholder_still_projects(tmp_path):
    """The store's text-only projection appends one `[screenshot]` per image part; those rows must project too."""
    image = tmp_path / "sample shot.png"
    image.write_bytes(b"image bytes")
    url = "data:image/png;base64," + base64.b64encode(image.read_bytes()).decode()
    path = str(image)
    parts = [{"type": "image_url", "image_url": {"url": url}}]
    legacy = [{"type": "text", "text": f"Caption\n\n[Image attached at: {path}]\n[screenshot]"}, *parts]
    current = [{"type": "text", "text": f"Caption\n@image:`{path}`\n[screenshot]"}, *parts]
    history = [{"role": "user", "content": legacy}, {"role": "user", "content": current}]

    displayed = server._history_to_messages(history)
    assert displayed == [{"role": "user", "text": f"Caption\n\n@image:`{path}`"},
                         {"role": "user", "text": f"Caption\n@image:`{path}`"}]


def test_screenshot_placeholder_without_image_part_stays_unprojected(tmp_path):
    """Text-only rows carry no inline payload to verify against, so they keep whatever was stored."""
    image = tmp_path / "shot.png"
    image.write_bytes(b"image bytes")
    row = {"role": "user", "content": [{"type": "text", "text": f"Caption\n@image:{image}\n[screenshot]"}]}
    assert server._history_to_messages([row])[0]["text"] == f"Caption\n@image:{image}\n[screenshot]"


def test_unavailable_or_mismatched_image_keeps_inline_payload(tmp_path):
    image = tmp_path / "shot.png"
    image.write_bytes(b"new bytes")
    url = "data:image/png;base64," + base64.b64encode(b"old bytes").decode()
    parts = [{"type": "text", "text": f"Caption\n@image:{image}"},
             {"type": "image_url", "image_url": {"url": url}}]
    row = {"role": "user", "content": parts}
    assert url in server._history_to_messages([row])[0]["text"]
    image.unlink()
    assert url in server._history_to_messages([row])[0]["text"]


def test_plain_string_marker_row_projects_refs(tmp_path):
    """#172311: the store keeps an attached image only as the hint text plus one placeholder per
    flattened image part. A client without a marker fallback (Mobile) paints that path verbatim,
    so the projection itself turns the hint into the ref the file on disk backs."""
    image = tmp_path / "upload_x.png"
    image.write_bytes(b"image bytes")
    path = str(image)
    stored = f"[Image attached at: {path}]\n[screenshot]"
    row = {"role": "user", "content": stored}

    assert server._history_to_messages([row]) == [{"role": "user", "text": f"@image:{path}"}]
    assert row["content"] is stored


def test_plain_string_marker_row_without_placeholders_projects_refs(tmp_path):
    image = tmp_path / "upload_x.png"
    image.write_bytes(b"image bytes")
    path = str(image)
    row = {"role": "user", "content": f"Look at this\n\n[Image attached at: {path}]"}

    assert server._history_to_messages([row]) == [
        {"role": "user", "text": f"Look at this\n\n@image:{path}"}]


def test_stock_caption_marker_row_projects_refs(tmp_path):
    """#164606: a caption-less upload carries the stock question ahead of the hint (API admission
    inserts it). The bubble shows the image alone: the stock question is the model's prompt, not
    the user's words, and the path is scaffolding."""
    image = tmp_path / "upload_x.png"
    image.write_bytes(b"image bytes")
    url = "data:image/png;base64," + base64.b64encode(image.read_bytes()).decode()
    path = str(image)
    row = {"role": "user", "content": [
        {"type": "text", "text": f"What do you see in this image?\n\n[Image attached at: {path}]"},
        {"type": "image_url", "image_url": {"url": url}}]}

    assert server._history_to_messages([row]) == [{"role": "user", "text": f"@image:{path}"}]


def test_plain_string_marker_row_keeps_what_it_cannot_back_with_a_file(tmp_path):
    """Only a hint naming an absolute path to an existing regular file becomes a ref; anything
    else (missing file, `~`-relative path) stays exactly as stored."""
    image = tmp_path / "upload_x.png"
    image.write_bytes(b"image bytes")
    missing = f"[Image attached at: {image}]\n[screenshot]"
    image.unlink()
    relative = "[Image attached at: ~/.hermes/cache/documents/native-inputs/abc/upload_x.png]\n[screenshot]"

    for stored in (missing, relative):
        assert server._history_to_messages([{"role": "user", "content": stored}]) == [
            {"role": "user", "text": stored}]

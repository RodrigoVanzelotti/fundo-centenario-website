import argparse
import re
from hashlib import sha256
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description="Atualiza o cabeçalho e o rodapé do HTML estático.")
    parser.add_argument("--check", action="store_true", help="Verifica as páginas sem gravar alterações.")
    args = parser.parse_args()

    tools_dir = Path(__file__).resolve().parent
    frontend = tools_dir.parent / "frontend"
    site_css = frontend / "assets/css/site.css"
    css_bytes = site_css.read_bytes().replace(b"\r\n", b"\n")
    site_version = sha256(css_bytes).hexdigest()[:12]
    components = {
        name: (tools_dir / "frontend" / f"{name}.html").read_text(encoding="utf-8").rstrip()
        for name in ("header", "footer")
    }
    project_pages = {
        "/edital-de-projetos/", "/programa-bolsa-de-permanencia/",
        "/programa-de-mentoria/", "/comunidade-alumni/", "/vagas-e-carreira/",
    }
    updates = {}
    for page in sorted(frontend.rglob("index.html")):
        original = page.read_text(encoding="utf-8")
        rendered = re.sub(
            r'href="(?:/|\.\./)?assets/css/site\.css(?:\?v=[a-f0-9]+)?"',
            f'href="/assets/css/site.css?v={site_version}"',
            original,
        )
        directory = page.parent.relative_to(frontend)
        route = f"/{directory.as_posix()}/" if directory.parts else "/"
        active_route = "/projetos/" if route in project_pages else route
        for name, fragment in components.items():
            if name == "header" and active_route != "/":
                fragment = fragment.replace(
                    f'href="{active_route}">', f'href="{active_route}" aria-current="page">', 1,
                )
            start = f"  <!-- shared:{name} -->"
            end = f"  <!-- /shared:{name} -->"
            if rendered.count(start) != 1 or rendered.count(end) != 1:
                parser.error(f"{page.relative_to(frontend)} precisa de um bloco shared:{name}.")
            rendered, count = re.subn(
                rf"{re.escape(start)}\n.*?{re.escape(end)}",
                lambda _: f"{start}\n{fragment}\n{end}",
                rendered,
                flags=re.DOTALL,
            )
            if count != 1:
                parser.error(f"Bloco shared:{name} inválido em {page.relative_to(frontend)}.")
        if rendered != original:
            updates[page] = rendered

    if args.check and updates:
        stale = ", ".join(str(page.relative_to(frontend)) for page in updates)
        parser.error(f"Páginas desatualizadas em frontend/: {stale}. Rode python tools/sync_frontend.py.")
    for page, rendered in updates.items():
        page.write_text(rendered, encoding="utf-8")


if __name__ == "__main__":
    main()

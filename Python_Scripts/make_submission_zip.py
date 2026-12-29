"""提交打包（H57）：Python_Scripts + CAD_Models + Documentation → Capstone_submission.zip"""
import zipfile
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent


def main():
    targets = ["Python_Scripts", "CAD_Models", "Documentation"]
    zpath = BASE / "Capstone_submission.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as zf:
        for t in targets:
            root = BASE / t
            for p in sorted(root.rglob("*")):
                if p.is_file() and "__pycache__" not in p.parts:
                    zf.write(p, p.relative_to(BASE))
    print("Capstone_submission.zip %.1f KB" % (zpath.stat().st_size / 1024))


if __name__ == "__main__":
    main()
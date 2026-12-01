"""Deterministic validation for model-generated Manim source.

This is a defence-in-depth boundary, not the only sandbox. Generated code may
only import Manim, maths, and NumPy; define one ``AceFlowScene(Scene)``; and use
ordinary animation APIs. File, process, network, introspection, and LaTeX
access are rejected before the renderer ever executes the source.
"""

from __future__ import annotations

import ast

ALLOWED_TOP_LEVEL_IMPORTS = {
    ("manim", frozenset({"*"})),
    ("math", frozenset({"*"})),
    ("numpy", frozenset({"*", "np"})),
}

BANNED_NAMES = frozenset(
    {
        "__builtins__",
        "__import__",
        "open",
        "exec",
        "eval",
        "compile",
        "input",
        "breakpoint",
        "help",
        "exit",
        "quit",
        "globals",
        "locals",
        "vars",
        "dir",
        "getattr",
        "setattr",
        "delattr",
        "type",
        "object",
        "super",
        "id",
        "hash",
        "memoryview",
        "print",
        "os",
        "sys",
        "subprocess",
        "socket",
        "pathlib",
        "path",
        "shutil",
        "requests",
        "httpx",
        "urllib",
        "importlib",
        "builtins",
        "ctypes",
        "multiprocessing",
        "threading",
        "signal",
        "resource",
        "tempfile",
        "pickle",
        "marshal",
        "inspect",
        "config",
        "tempconfig",
        "Tex",
        "MathTex",
        "TexTemplate",
        "SingleStringMathTex",
        "ImageMobject",
        "ImageMobjectFromCamera",
        "VideoMobject",
        "SVGMobject",
        "VMobjectFromSVGPath",
    }
)

BANNED_ATTRIBUTES = frozenset(
    {
        "open",
        "read",
        "read_text",
        "read_bytes",
        "write",
        "write_text",
        "write_bytes",
        "writelines",
        "unlink",
        "remove",
        "rmdir",
        "mkdir",
        "chdir",
        "listdir",
        "scandir",
        "stat",
        "system",
        "popen",
        "spawn",
        "spawnl",
        "spawnv",
        "fork",
        "forkpty",
        "execv",
        "execve",
        "execl",
        "kill",
        "connect",
        "urlopen",
        "save",
        "save_image",
        "to_file",
        "to_json",
        "run",
        "call",
        # NumPy file/network helpers are not needed by educational scenes and
        # would otherwise provide a second path to the filesystem.
        "load",
        "loads",
        "loadtxt",
        "genfromtxt",
        "fromfile",
        "memmap",
        "savetxt",
        "savez",
        "savez_compressed",
        "tofile",
        "DataSource",
        "ctypeslib",
        "load_library",
        "npyio",
    }
)

BANNED_NODE_TYPES = (
    ast.AsyncFunctionDef,
    ast.AsyncFor,
    ast.AsyncWith,
    ast.Await,
    ast.Global,
    ast.Nonlocal,
    ast.With,
    ast.AsyncWith,
    ast.Yield,
    ast.YieldFrom,
)

MAX_SOURCE_CHARS = 60_000
MAX_SOURCE_LINES = 2_000


class SourceValidationError(ValueError):
    def __init__(self, issues: list[str]) -> None:
        self.issues = issues
        super().__init__("Generated Manim source failed validation: " + "; ".join(issues[:5]))


def _import_allowed(node: ast.Import | ast.ImportFrom) -> bool:
    if isinstance(node, ast.Import):
        return all(
            (alias.name, frozenset({alias.asname} if alias.asname else {"*"}))
            in ALLOWED_TOP_LEVEL_IMPORTS
            for alias in node.names
        )
    if node.level:
        return False
    module = node.module or ""
    names = frozenset(alias.name for alias in node.names)
    return (module, names) in ALLOWED_TOP_LEVEL_IMPORTS


def validate_manim_source(source: str) -> list[str]:
    """Return human-readable issues; an empty list means the source is safe."""
    if not isinstance(source, str) or not source.strip():
        return ["source is empty"]
    if len(source) > MAX_SOURCE_CHARS:
        return [f"source exceeds {MAX_SOURCE_CHARS} characters"]
    if source.count("\n") + 1 > MAX_SOURCE_LINES:
        return [f"source exceeds {MAX_SOURCE_LINES} lines"]
    if "\x00" in source:
        return ["source contains a null byte"]

    try:
        tree = ast.parse(source, filename="<generated-scene>")
    except (SyntaxError, ValueError) as exc:
        return [f"source is not valid Python: {exc}"]

    issues: list[str] = []
    body = tree.body
    if (
        body
        and isinstance(body[0], ast.Expr)
        and isinstance(body[0].value, ast.Constant)
        and isinstance(body[0].value.value, str)
    ):
        body = body[1:]

    allowed_imports: set[int] = set()
    classes: list[ast.ClassDef] = []
    for node in body:
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            if not _import_allowed(node):
                issues.append(f"line {node.lineno}: import is not allowed")
            else:
                allowed_imports.add(id(node))
        elif isinstance(node, ast.ClassDef):
            classes.append(node)
        else:
            issues.append(
                f"line {getattr(node, 'lineno', 1)}: only imports and the scene class are allowed "
                "at module level"
            )

    if len(classes) != 1:
        issues.append("source must define exactly one scene class")
    if not classes:
        return issues

    scene = classes[0]
    if scene.name != "AceFlowScene":
        issues.append("scene class must be named AceFlowScene")
    if scene.decorator_list or scene.keywords:
        issues.append("scene class decorators and keywords are not allowed")
    if (
        len(scene.bases) != 1
        or not isinstance(scene.bases[0], ast.Name)
        or scene.bases[0].id != "Scene"
    ):
        issues.append("AceFlowScene must inherit directly from Scene")

    construct: ast.FunctionDef | None = None
    for node in scene.body:
        if (
            isinstance(node, ast.Expr)
            and isinstance(node.value, ast.Constant)
            and isinstance(node.value.value, str)
        ):
            continue
        if isinstance(node, ast.FunctionDef) and node.name == "construct" and construct is None:
            construct = node
            continue
        issues.append("scene class may only contain a construct method")
        break
    if construct is None:
        issues.append("AceFlowScene must define construct(self)")
        return issues
    if construct.decorator_list:
        issues.append("construct decorators are not allowed")
    args = [argument.arg for argument in construct.args.args]
    if (
        args != ["self"]
        or construct.args.vararg is not None
        or construct.args.kwarg is not None
        or construct.args.kwonlyargs
        or construct.args.defaults
    ):
        issues.append("construct must take only self")
    if len(construct.body) == 1 and isinstance(construct.body[0], ast.Expr):
        issues.append("construct must contain at least one animation statement")

    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)) and id(node) not in allowed_imports:
            issues.append(f"line {node.lineno}: imports are only allowed at module level")
        if isinstance(node, BANNED_NODE_TYPES):
            issues.append(
                f"line {getattr(node, 'lineno', 1)}: {type(node).__name__} is not allowed"
            )
        if isinstance(node, ast.Name) and (node.id.startswith("_") or node.id in BANNED_NAMES):
            issues.append(f"line {node.lineno}: name {node.id!r} is not allowed")
        if isinstance(node, ast.Attribute) and (
            node.attr.startswith("_") or node.attr in BANNED_ATTRIBUTES
        ):
            issues.append(f"line {node.lineno}: attribute {node.attr!r} is not allowed")
        if isinstance(node, ast.ClassDef) and node is not scene:
            issues.append(f"line {node.lineno}: nested classes are not allowed")

    # Keep the first occurrence of each issue and cap the list for a concise UI.
    unique: list[str] = []
    seen: set[str] = set()
    for issue in issues:
        if issue not in seen:
            seen.add(issue)
            unique.append(issue)
    return unique[:30]


def ensure_valid_manim_source(source: str) -> None:
    issues = validate_manim_source(source)
    if issues:
        raise SourceValidationError(issues)

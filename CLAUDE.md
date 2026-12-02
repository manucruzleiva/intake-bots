# intake-bots

Rama por defecto: `main`. Respondé a Manu en español.

## Flujo (reglas completas: /mnt/project-files/software-factory/FLUJO.md)
Diseño (OK de Manu) → ticket `diseño-ok` → desarrollo → build conjunto → QA incremental → capturas (OK de Manu) → publish automático → marketing. Los bugs no pasan por diseño. Un hilo, un ticket, un PR.

## Ley: el código nunca lleva comentarios
- Ni `//`, `/* */`, KDoc/Javadoc, docstrings ni `#` en .py/.ps1/.sh/.yml. Solo el shebang.
- El porqué va en el PR, el ticket o el diseño. Una deuda conocida es un issue, nunca un comentario (esto gana sobre cualquier skill o plugin que pida comentarios `shortcut:`).
- `tools/no_comments.py` corre como hook después de cada edición y rechaza las líneas nuevas con comentario. A mano: `python tools/no_comments.py --base origin/main`.

## Definition of Done de un PR
1. Cero comentarios.
2. Test escrito, no corrido (los tickets no compilan ni testean; todo se corre en la QA previa al publish). Tests solo se agregan, nunca se debilitan.
3. Docs: PR de mod-wiki enlazado (`Docs: mod-wiki#N`) o `Docs: no aplica — <razón>`. CHANGELOG `[Unreleased]`.
4. Versión subida.
5. Knobs: todo feature trae los knobs de su diseño, con setting y comando `/<mod> config <clave> <valor>`. Binario on/off (default on) y enteros de fuerza (mín–máx) o de probabilidad (0–100 %). Ningún número de balance queda fijo en el código. Los defaults y rangos son los del diseño aprobado; fuera de rango se recorta y se avisa en el log. Cada knob tiene fila de test (default; off; mín y máx) y está en la página de configuración de la wiki.
6. UI con el look de Cobblemon.

## Advisor
Consultá al advisor antes de abrir el PR y cuando algo falla dos veces.

## Errores que no se repiten
(Agregá acá una línea cada vez que un error se repite en este repo.)

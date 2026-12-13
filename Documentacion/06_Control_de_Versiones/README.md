# Control de versiones - LogicLab

Repositorio: https://github.com/Andresosky590/LogicLab_Sistema_de_Informacion_Repositorio

| Rama | Contenido |
|---|---|
| backend | API Node.js/Express (desplegada en AWS y Azure) |
| frontend | Web React y app Flutter (desplegada en AWS y Azure) |
| documentacion | Entregables del proyecto |
| main | Rama principal |

Flujo de trabajo: los cambios se hacen en una rama temporal y entran por solicitud de cambios (pull request) que revisa y fusiona el dueño de la rama.

- PR #2: corrección del defecto DEF-01 (rama backend)
- PR #3: ingreso del cliente solo por código QR (rama frontend)
- PR #4: se quita del login web el aviso para el cliente sobre el código QR (rama frontend)
- PR #5: unión de backend a main (DEF-01, pruebas Jest)
- PR #6: unión de frontend a main (ingreso del cliente por QR, login sin aviso QR)
- PR #7: pruebas E2E con Playwright y Selenium IDE en LogicLab__Proyecto/Pruebas_E2E (rama main)
- PR #8: se restaura PqrsfModel.js en main (OBS-01)
- Release v1.0.1: instalador APK publicado en GitHub (Releases)
- PR #9: SEL-01 actualizado para el login sin aviso para el cliente (rama main)
- PR #10 y #11: documentación del login sin aviso QR y Figura 39 del documento de pruebas (rama documentacion)
- PR #12: la app móvil pasa sola al servidor de respaldo en Azure si AWS no responde (rama frontend)
- PR #13: unión de frontend a main (cambio automático al servidor de respaldo)
- Release v1.0.2: instalador APK con el cambio automático al servidor de respaldo, probado el 10 y 11/12/2026 con AWS apagado: conmutación (CR-01) y regreso de los datos a AWS (CR-02) del documento de pruebas

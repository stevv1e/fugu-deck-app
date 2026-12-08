from .registry import obj, tool


@tool(
    "capability_catalog",
    "Компактный каталог доступных в этом универсальном чате возможностей. Вызывай перед выбором инструментов; "
    "возвращает только имена групп и инструментов, без их полных схем.",
    obj({}),
    group="capabilities",
    title="Каталог возможностей",
)
async def capability_catalog(ctx, args):
    if not ctx.run or not ctx.run.universal:
        raise ValueError("Каталог доступен только в универсальном чате")
    return ctx.orchestrator.capability_catalog(ctx.run)


@tool(
    "capability_activate",
    "Подключить полные схемы нужных групп инструментов на следующие шаги. Это не меняет права агента и не отменяет "
    "подтверждения. После активации вызови нужный инструмент следующим действием.",
    obj({"groups": {"type": "array", "items": {"type": "string"}, "minItems": 1, "maxItems": 3}}, ["groups"]),
    group="capabilities",
    title="Подключение возможностей",
)
async def capability_activate(ctx, args):
    if not ctx.run or not ctx.run.universal:
        raise ValueError("Возможности подключаются только в универсальном чате")
    requested = args.get("groups")
    if not isinstance(requested, list) or not requested or len(requested) > 3 or any(not isinstance(item, str) for item in requested):
        raise ValueError("groups — от 1 до 3 строковых идентификаторов групп")
    catalog = ctx.orchestrator.capability_catalog(ctx.run)
    available = {group["id"] for group in catalog["groups"]}
    unknown = sorted(set(requested) - available)
    if unknown:
        raise ValueError(f"Группы недоступны этому агенту: {', '.join(unknown)}")
    for group in dict.fromkeys(requested):
        await ctx.orchestrator.prepare_capability(ctx.run, group)
    refreshed = {group["id"]: group["tools"] for group in ctx.orchestrator.capability_catalog(ctx.run)["groups"]}
    empty = sorted({group for group in requested if not refreshed.get(group)})
    if empty:
        raise ValueError(f"После проверки группы не предоставили инструментов: {', '.join(empty)}")
    active = set(ctx.run.state.get("capabilities") or [])
    active.update(requested)
    ctx.run.state["capabilities"] = sorted(active)
    await ctx.orchestrator.db.save_run(ctx.run)
    tools = [tool.name for tool in ctx.orchestrator.tools_for(ctx.run) if tool.group in active]
    return {"activated": sorted(active), "tools": tools, "note": "Права и правила подтверждений не изменились."}

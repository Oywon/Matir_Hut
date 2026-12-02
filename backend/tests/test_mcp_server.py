import asyncio

from mcp import Client

from app.mcp_server import server


def test_mcp_exposes_only_read_only_public_tools(client):
    async def exercise_server():
        async with Client(server) as mcp_client:
            listing = await mcp_client.list_tools()
            tools = listing.tools
            names = {tool.name for tool in tools}
            assert names == {
                "get_fair_price_range",
                "get_public_market_summary",
                "search_verified_sources",
            }
            assert all(tool.annotations and tool.annotations.read_only_hint for tool in tools)
            result = await mcp_client.call_tool(
                "get_public_market_summary", {"district": "Faridpur", "crop": "onion"}
            )
            assert not result.is_error
            assert result.structured_content["suppressed"] is True

    asyncio.run(exercise_server())

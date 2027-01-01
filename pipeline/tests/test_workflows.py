import re
from pathlib import Path

WORKFLOWS = Path(__file__).resolve().parents[2] / ".github" / "workflows"
FILES = sorted(WORKFLOWS.glob("*.yml"))


def test_there_are_workflows_to_check():
    assert {f.name for f in FILES} >= {"pipeline.yml", "keepalive.yml", "test.yml", "owner-notice.yml"}


def test_every_action_is_pinned_to_a_commit():
    for f in FILES:
        for ref in re.findall(r"^\s*-?\s*uses:\s*(\S+)", f.read_text(encoding="utf-8"), re.M):
            assert re.fullmatch(r"[\w.-]+/[\w./-]+@[0-9a-f]{40}", ref), f"{f.name}: {ref}"


def test_keepalive_turns_every_scheduled_workflow_back_on():
    # GitHub switches scheduled workflows off after 60 days without activity in the repository.
    keepalive = (WORKFLOWS / "keepalive.yml").read_text(encoding="utf-8")
    scheduled = [f.name for f in FILES if re.search(r"^\s*schedule:", f.read_text(encoding="utf-8"), re.M)]
    assert "owner-notice.yml" in scheduled
    for name in scheduled:
        assert f"actions/workflows/{name}/enable" in keepalive, name


def test_the_owner_notice_gets_the_database_and_a_token_that_can_only_write_issues():
    text = (WORKFLOWS / "owner-notice.yml").read_text(encoding="utf-8")
    assert re.search(r"^permissions:\n  issues: write\n  contents: read\n", text, re.M)
    assert "uv run collegedata owner-notice" in text
    assert "DATABASE_URL: ${{ secrets.DATABASE_URL }}" in text
    assert "GITHUB_TOKEN: ${{ github.token }}" in text
    # No other secret is handed to it.
    assert re.findall(r"secrets\.(\w+)", text) == ["DATABASE_URL"]


def test_every_job_can_be_run_by_hand_and_every_source_has_a_schedule():
    from collegedata.runner import REGISTRY
    text = (WORKFLOWS / "pipeline.yml").read_text(encoding="utf-8")
    options = re.search(r"options:\n((?:\s+- \w+\n)+)", text).group(1)
    assert set(re.findall(r"- (\w+)", options)) == set(REGISTRY)
    crons = re.findall(r'- cron: "([^"]+)"', text)
    cases = dict(re.findall(r'"([^"]+)"\) JOB=(\w+) ;;', text))
    assert sorted(crons) == sorted(cases) and len(crons) == len(set(crons))
    assert set(cases.values()) == set(REGISTRY) - {"tw_tidy"}   # tw_tidy follows the Taiwanese sources


def test_names_are_tidied_after_every_source_that_adds_taiwanese_programmes():
    text = (WORKFLOWS / "pipeline.yml").read_text(encoding="utf-8")
    after = re.search(r"fromJSON\('(\[.*?\])'\)", text).group(1)
    assert set(re.findall(r'"(\w+)"', after)) == {"uac", "cac_sieve", "cac_rules", "cac_star", "jctv"}

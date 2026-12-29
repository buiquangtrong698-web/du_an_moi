from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select

from ..dependencies import AdminMember, DbSession, require_admin
from ..model import Rule
from ..schema import RuleCreate, RuleRead, RuleUpdate
from ..services import add_notification, reject_blank_fields, reject_null_fields

router = APIRouter(prefix="/api/rules", tags=["rules"])


@router.get("", response_model=list[RuleRead])
def list_rules(db: DbSession):
    return db.scalars(select(Rule).order_by(Rule.position, Rule.id)).all()


@router.post("", response_model=RuleRead, status_code=status.HTTP_201_CREATED)
def create_rule(payload: RuleCreate, member: AdminMember, db: DbSession):
    reject_blank_fields({"title": payload.title, "content": payload.content})
    rule = Rule(
        title=payload.title.strip(),
        content=payload.content.strip(),
        position=payload.position,
        created_by=member.id,
    )
    db.add(rule)
    add_notification(db, "rule", "Quy định mới", f"{rule.title}: {rule.content}")
    db.commit()
    db.refresh(rule)
    return rule


@router.patch(
    "/{rule_id}",
    response_model=RuleRead,
    dependencies=[Depends(require_admin)],
)
def update_rule(rule_id: int, payload: RuleUpdate, db: DbSession):
    reject_null_fields(payload, {"title", "content", "position"})
    rule = db.get(Rule, rule_id)
    if not rule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy quy định.",
        )
    values = payload.model_dump(exclude_unset=True)
    reject_blank_fields(values)
    for field, value in values.items():
        setattr(rule, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(rule)
    return rule


@router.delete(
    "/{rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
def delete_rule(rule_id: int, db: DbSession):
    rule = db.get(Rule, rule_id)
    if not rule:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy quy định.",
        )
    db.delete(rule)
    db.commit()

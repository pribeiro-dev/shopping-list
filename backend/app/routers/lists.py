from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Item, ShoppingList, User
from ..schemas import ListCreate, ListOut, ListUpdate

router = APIRouter(prefix="/api/lists", tags=["lists"])


def _serialize(db: Session, lst: ShoppingList) -> ListOut:
    total = db.scalar(
        select(func.count(Item.id)).where(Item.list_id == lst.id)
    ) or 0
    checked = db.scalar(
        select(func.count(Item.id)).where(
            Item.list_id == lst.id, Item.is_checked.is_(True)
        )
    ) or 0
    out = ListOut.model_validate(lst)
    out.item_count = total
    out.checked_count = checked
    return out


@router.get("", response_model=list[ListOut])
def get_lists(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[ListOut]:
    # All lists are shared across the household.
    lists = db.scalars(
        select(ShoppingList).order_by(ShoppingList.created_at.desc())
    ).all()
    return [_serialize(db, lst) for lst in lists]


@router.post("", response_model=ListOut, status_code=status.HTTP_201_CREATED)
def create_list(
    payload: ListCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ListOut:
    lst = ShoppingList(name=payload.name.strip(), created_by_id=current_user.id)
    db.add(lst)
    db.commit()
    db.refresh(lst)
    return _serialize(db, lst)


def _get_or_404(db: Session, list_id: int) -> ShoppingList:
    lst = db.get(ShoppingList, list_id)
    if lst is None:
        raise HTTPException(status_code=404, detail="List not found")
    return lst


@router.get("/{list_id}", response_model=ListOut)
def get_list(
    list_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ListOut:
    return _serialize(db, _get_or_404(db, list_id))


@router.patch("/{list_id}", response_model=ListOut)
def rename_list(
    list_id: int,
    payload: ListUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> ListOut:
    lst = _get_or_404(db, list_id)
    lst.name = payload.name.strip()
    db.commit()
    db.refresh(lst)
    return _serialize(db, lst)


@router.delete("/{list_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_list(
    list_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Response:
    lst = _get_or_404(db, list_id)
    db.delete(lst)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

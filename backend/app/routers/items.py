from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Item, ShoppingList, User
from ..schemas import ItemCreate, ItemOut, ItemUpdate

router = APIRouter(prefix="/api", tags=["items"])


def _list_or_404(db: Session, list_id: int) -> ShoppingList:
    lst = db.get(ShoppingList, list_id)
    if lst is None:
        raise HTTPException(status_code=404, detail="List not found")
    return lst


def _item_or_404(db: Session, item_id: int) -> Item:
    item = db.get(Item, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found")
    return item


@router.get("/lists/{list_id}/items", response_model=list[ItemOut])
def get_items(
    list_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> list[ItemOut]:
    _list_or_404(db, list_id)
    # Unchecked first (oldest at top so the order is stable), then checked.
    items = db.scalars(
        select(Item)
        .where(Item.list_id == list_id)
        .order_by(Item.is_checked.asc(), Item.created_at.asc())
    ).all()
    return [ItemOut.model_validate(i) for i in items]


@router.post(
    "/lists/{list_id}/items",
    response_model=ItemOut,
    status_code=status.HTTP_201_CREATED,
)
def add_item(
    list_id: int,
    payload: ItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ItemOut:
    _list_or_404(db, list_id)
    item = Item(
        list_id=list_id,
        name=payload.name.strip(),
        quantity=(payload.quantity.strip() if payload.quantity else None) or None,
        added_by_id=current_user.id,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return ItemOut.model_validate(item)


@router.patch("/items/{item_id}", response_model=ItemOut)
def update_item(
    item_id: int,
    payload: ItemUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ItemOut:
    item = _item_or_404(db, item_id)

    if payload.name is not None:
        item.name = payload.name.strip()
    if payload.quantity is not None:
        item.quantity = payload.quantity.strip() or None
    if payload.is_checked is not None and payload.is_checked != item.is_checked:
        item.is_checked = payload.is_checked
        item.checked_by_id = current_user.id if payload.is_checked else None

    db.commit()
    db.refresh(item)
    return ItemOut.model_validate(item)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_item(
    item_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Response:
    item = _item_or_404(db, item_id)
    db.delete(item)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/lists/{list_id}/items/clear-checked",
    status_code=status.HTTP_204_NO_CONTENT,
)
def clear_checked(
    list_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> Response:
    _list_or_404(db, list_id)
    checked = db.scalars(
        select(Item).where(Item.list_id == list_id, Item.is_checked.is_(True))
    ).all()
    for item in checked:
        db.delete(item)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

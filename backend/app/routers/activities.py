"""Sample activity catalog & semantic exploration endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.genai.vector_store import vector_store
from app.models import Activity
from app.schemas import ActivityOut, ActivitySearchResult

router = APIRouter(prefix="/api/activities", tags=["activities"])


@router.get("/meta")
def get_catalog_meta(db: Session = Depends(get_db)):
    rows = db.query(Activity).all()
    cities: dict[str, dict] = {}
    categories: dict[str, int] = {}
    for a in rows:
        c = cities.setdefault(
            a.city,
            {
                "city": a.city,
                "count": 0,
                "min_cost_inr": a.estimated_cost_per_person_inr,
                "max_cost_inr": a.estimated_cost_per_person_inr,
                "indoor_count": 0,
                "image_path": a.image_path,
            },
        )
        c["count"] += 1
        c["min_cost_inr"] = min(c["min_cost_inr"], a.estimated_cost_per_person_inr)
        c["max_cost_inr"] = max(c["max_cost_inr"], a.estimated_cost_per_person_inr)
        if a.rainy_day_friendly:
            c["indoor_count"] += 1
        categories[a.category] = categories.get(a.category, 0) + 1

    return {
        "total_activities": len(rows),
        "is_sample_data": True,
        "disclaimer": "All activities, estimated INR prices, and suggested time windows are sample workshop data. Verify locally before visiting.",
        "cities": sorted(cities.values(), key=lambda x: -x["count"]),
        "categories": [{"name": k, "count": v} for k, v in sorted(categories.items())],
    }


@router.get("", response_model=list[ActivityOut])
def list_activities(
    city: str | None = None,
    category: str | None = None,
    rainy_only: bool = False,
    max_cost_inr: int | None = Query(default=None, ge=0),
    q: str | None = None,
    db: Session = Depends(get_db),
):
    query = db.query(Activity)
    if city and city.lower() != "all":
        query = query.filter(Activity.city.ilike(city))
    if category and category.lower() != "all":
        query = query.filter(Activity.category.ilike(category))
    if rainy_only:
        query = query.filter(Activity.rainy_day_friendly.is_(True))
    if max_cost_inr is not None:
        query = query.filter(Activity.estimated_cost_per_person_inr <= max_cost_inr)
    rows = query.order_by(Activity.city, Activity.estimated_cost_per_person_inr).all()
    if q and q.strip():
        ql = q.strip().lower()
        rows = [
            a for a in rows
            if ql in a.name.lower()
            or ql in a.description.lower()
            or ql in a.area.lower()
            or ql in a.category.lower()
            or any(ql in t.lower() for t in (a.tags or []))
        ]
    return [ActivityOut.model_validate(a) for a in rows]


@router.get("/semantic-search", response_model=list[ActivitySearchResult])
def semantic_search_activities(
    q: str = Query(..., min_length=2),
    city: str | None = None,
    rainy_only: bool = False,
    max_cost_inr: int | None = Query(default=None, ge=0),
    top_k: int = Query(default=12, ge=1, le=30),
    db: Session = Depends(get_db),
):
    res = vector_store.search(
        db=db,
        query=q,
        top_k=top_k,
        city=None if (not city or city.lower() == "all") else city,
        doc_type="activity",
        rainy_only=rainy_only,
        max_cost_per_person=max_cost_inr,
    )
    out = []
    for item in res["results"]:
        act = db.get(Activity, item["source_id"])
        if act is not None:
            out.append(
                ActivitySearchResult(
                    activity=ActivityOut.model_validate(act),
                    similarity_score=item["similarity_score"],
                    rank=item["rank"],
                    search_method=f"{res['search_method']} · {res['embedding_mode']}",
                )
            )
    return out


@router.get("/{activity_id}", response_model=ActivityOut)
def get_activity(activity_id: str, db: Session = Depends(get_db)):
    act = db.get(Activity, activity_id)
    if act is None:
        raise HTTPException(status_code=404, detail="Activity not found.")
    return ActivityOut.model_validate(act)

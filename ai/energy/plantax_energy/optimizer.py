import logging
import math
import threading
from dataclasses import dataclass

import numpy as np
from scipy.optimize import minimize_scalar

from plantax_energy.model import CO_MAX_PPM, O2_MAX, O2_MIN, HeaterModel

logger = logging.getLogger(__name__)

TANGENT_POINTS = 41
_SOLVER_LOCK = threading.Lock()


@dataclass(frozen=True)
class OptimizationResult:
    o2: float
    efficiency: float
    co: float
    solver: str
    o2_lower_bound: float


def feasible_o2_lower_bound(model: HeaterModel, co_max: float, o2_min: float) -> float:
    return max(o2_min, model.o2_floor_for_co(co_max))


def solve_with_pyomo(model: HeaterModel, co_max: float, o2_min: float, o2_max: float, solver_name: str = "appsi_highs") -> OptimizationResult | None:
    if not model.is_concave or model.co_curvature <= 0.0:
        return None
    try:
        import pyomo.environ as pyo
    except ImportError:
        return None
    rich_span = max(model.knot - o2_min, 1e-6)
    formulation = pyo.ConcreteModel(name="heater_o2_optimization")
    formulation.o2 = pyo.Var(bounds=(o2_min, o2_max))
    formulation.lean = pyo.Var(within=pyo.NonNegativeReals)
    formulation.rich = pyo.Var(bounds=(0.0, rich_span))
    formulation.rich_squared = pyo.Var(within=pyo.NonNegativeReals)
    formulation.co_gap = pyo.Var(within=pyo.NonNegativeReals)
    formulation.lean_definition = pyo.Constraint(expr=formulation.lean >= formulation.o2 - model.knot)
    formulation.rich_definition = pyo.Constraint(expr=formulation.rich >= model.knot - formulation.o2)
    formulation.rich_square_tangents = pyo.ConstraintList()
    for point in np.linspace(0.0, rich_span, TANGENT_POINTS):
        formulation.rich_square_tangents.add(formulation.rich_squared >= 2.0 * point * formulation.rich - point * point)
    formulation.co_gap_definition = pyo.Constraint(expr=formulation.co_gap >= model.co_knot - formulation.o2)
    co_headroom = max(co_max - model.co_base, 0.0)
    formulation.co_limit = pyo.Constraint(expr=formulation.co_gap <= math.sqrt(co_headroom / model.co_curvature))
    formulation.efficiency = pyo.Objective(
        expr=model.intercept + model.lean_slope * formulation.lean + model.rich_curvature * formulation.rich_squared,
        sense=pyo.maximize,
    )
    with _SOLVER_LOCK:
        solver = pyo.SolverFactory(solver_name)
        try:
            if not solver.available(exception_flag=False):
                return None
        except Exception:
            return None
        try:
            outcome = solver.solve(formulation)
        except Exception as error:
            logger.warning("pyomo solve failed: %s", error)
            return None
    termination = str(getattr(getattr(outcome, "solver", None), "termination_condition", "")).lower()
    if "optimal" not in termination:
        logger.warning("pyomo termination %s", termination)
        return None
    o2 = float(pyo.value(formulation.o2))
    return OptimizationResult(o2, float(model.efficiency(o2)), float(model.co(o2)), f"pyomo-{solver_name.replace('appsi_', '')}", feasible_o2_lower_bound(model, co_max, o2_min))


def solve_with_scipy(model: HeaterModel, co_max: float, o2_min: float, o2_max: float) -> OptimizationResult:
    lower = feasible_o2_lower_bound(model, co_max, o2_min)
    result = minimize_scalar(lambda value: -model.efficiency(value), bounds=(lower, o2_max), method="bounded", options={"xatol": 1e-4})
    o2 = float(result.x)
    return OptimizationResult(o2, float(model.efficiency(o2)), float(model.co(o2)), "scipy-bounded", lower)


def optimize_o2(model: HeaterModel, co_max: float = CO_MAX_PPM, o2_min: float = O2_MIN, o2_max: float = O2_MAX, prefer_pyomo: bool = True) -> OptimizationResult:
    if prefer_pyomo:
        result = solve_with_pyomo(model, co_max, o2_min, o2_max)
        if result is not None:
            return result
    return solve_with_scipy(model, co_max, o2_min, o2_max)

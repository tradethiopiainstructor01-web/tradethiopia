import { useEffect, useState } from "react";
import axiosInstance from "../services/axiosInstance";

// Departments, teams, positions and access roles, loaded once and shared by every screen.
// HR manages them on the Departments page; nothing here is hard-coded.

const keyOf = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

let current = null;
let pending = null;
const listeners = new Set();

const build = (data = {}) => {
  const departments = data.departments || [];
  const positions = data.positions || [];
  const accessRoles = data.accessRoles || [];
  const byId = new Map(departments.map((dept) => [String(dept._id), dept]));

  const pathOf = (dept) => {
    const names = [];
    let node = dept;
    for (let steps = 0; node && steps < 20; steps += 1) {
      names.unshift(node.name);
      node = node.parent ? byId.get(String(node.parent)) : null;
    }
    return names;
  };

  // Active departments in tree order: each one followed by its own teams.
  const active = departments.filter((dept) => dept.status === "active");
  const children = new Map();
  active.forEach((dept) => {
    const parent = dept.parent && byId.get(String(dept.parent))?.status === "active" ? String(dept.parent) : "";
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(dept);
  });
  const tree = [];
  const walk = (parentId, depth) => {
    (children.get(parentId) || []).forEach((dept) => {
      tree.push({ ...dept, depth, path: pathOf(dept), label: pathOf(dept).join(" › ") });
      walk(String(dept._id), depth + 1);
    });
  };
  walk("", 0);

  const roleLabels = new Map(accessRoles.map((role) => [keyOf(role.value), role.label]));
  const departmentByName = new Map(departments.map((dept) => [keyOf(dept.name), dept]));
  // Within a department: Officer, Team Leader, Manager, Executive, then the order HR set.
  const rank = new Map((data.levels || []).map((level, i) => [level.value, i]));
  const withDept = positions
    .map((position) => ({
      ...position,
      departmentName: byId.get(String(position.department))?.name || "",
    }))
    .sort((a, b) => (rank.get(a.level) ?? 99) - (rank.get(b.level) ?? 99) || (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));

  return {
    loaded: true,
    raw: data,
    departments,
    tree,
    positions: withDept,
    activePositions: withDept.filter((p) => p.status === "active" && byId.get(String(p.department))?.status === "active"),
    accessRoles,
    levels: data.levels || [],
    workTypes: data.workTypes || [],
    departmentById: (id) => byId.get(String(id)) || null,
    departmentByName: (name) => departmentByName.get(keyOf(name)) || null,
    positionById: (id) => withDept.find((p) => String(p._id) === String(id)) || null,
    roleLabel: (role) => roleLabels.get(keyOf(role)) || role || "",
    levelLabel: (level) => (data.levels || []).find((l) => l.value === level)?.label || level || "",
    workTypeLabel: (type) => (data.workTypes || []).find((t) => t.value === type)?.label || type || "",
  };
};

const EMPTY = { ...build(), loaded: false };

export const refreshOrganization = () => {
  pending = axiosInstance
    .get("/organization")
    .then((res) => {
      current = build(res.data?.data);
      listeners.forEach((notify) => notify(current));
      return current;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
};

export default function useOrganization() {
  const [org, setOrg] = useState(current || EMPTY);
  const [error, setError] = useState(null);

  useEffect(() => {
    listeners.add(setOrg);
    if (!current) {
      (pending || refreshOrganization()).catch((err) => {
        setError(err?.response?.data?.message || "Could not load departments");
      });
    }
    return () => listeners.delete(setOrg);
  }, []);

  return { ...org, error, refresh: refreshOrganization };
}

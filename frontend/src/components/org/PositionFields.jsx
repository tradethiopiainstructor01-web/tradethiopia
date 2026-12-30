import { Badge, FormControl, FormHelperText, FormLabel, HStack, Select, SimpleGrid, Text } from "@chakra-ui/react";
import useOrganization from "../../hooks/useOrganization";

const NONE = "__none";

// Department dropdown in tree order (teams indented under their department).
// A value that is not in the list (old free text) is still shown so nothing is lost.
export function DepartmentSelect({ value, onChange, placeholder = "Select department", ...props }) {
  const org = useOrganization();
  const known = !value || org.departmentByName(value);
  return (
    <Select
      placeholder={org.loaded ? placeholder : "Loading departments…"}
      value={value || ""}
      onChange={(e) => onChange(e.target.value, org.departmentByName(e.target.value))}
      {...props}
    >
      {!known && <option value={value}>{value} (not in the official list)</option>}
      {org.tree.map((dept) => (
        <option key={dept._id} value={dept.name}>
          {`${"\u00A0\u00A0\u00A0".repeat(dept.depth)}${dept.depth ? "↳ " : ""}${dept.name}`}
        </option>
      ))}
    </Select>
  );
}

// What a form sends to /users for the department and position part.
export const placementPayload = (form) => {
  if (form.positionId) return { positionId: form.positionId };
  if (form.positionTouched) return { positionId: null, role: form.role, department: form.department };
  return { role: form.role, department: form.department };
};

// A user record without the fields the position controls, so a stale copy cannot override it.
export const withoutPlacement = (user = {}) => {
  const rest = { ...user };
  ["role", "department", "positionId", "jobTitle"].forEach((field) => delete rest[field]);
  return rest;
};

export const placementFromUser = (user = {}) => ({
  department: user.department || "",
  positionId: user.positionId ? String(user.positionId) : "",
  role: user.role || "",
  positionTouched: false,
});

// Department then position. Choosing a position fills in the access and the department.
// value: { department, positionId, role }. onChange receives the fields that changed.
export default function PositionFields({ value, onChange, size = "md", isRequired = false, columns = { base: 1, md: 2 } }) {
  const org = useOrganization();
  const position = value.positionId ? org.positionById(value.positionId) : null;
  const inDepartment = org.activePositions.filter((p) => !value.department || p.departmentName === value.department);

  const pickDepartment = (name) => {
    const keepPosition = position && position.departmentName === name;
    onChange({ department: name, positionId: keepPosition ? value.positionId : "", positionTouched: true });
  };

  const pickPosition = (id) => {
    if (id === NONE) return onChange({ positionId: "", role: "employee", positionTouched: true });
    const chosen = org.positionById(id);
    if (!chosen) return onChange({ positionId: "", positionTouched: true });
    return onChange({ positionId: id, role: chosen.accessRole, department: chosen.departmentName, positionTouched: true });
  };

  // Group by department when none is chosen, so the list still reads clearly.
  const groups = org.tree
    .map((dept) => ({ dept, items: inDepartment.filter((p) => String(p.department) === String(dept._id)) }))
    .filter((group) => group.items.length);

  const positionValue = value.positionId || (value.positionTouched && value.role === "employee" ? NONE : "");
  const hasOldPosition = value.positionId && !position;
  const inactive = position && position.status !== "active";

  return (
    <SimpleGrid columns={columns} spacing={4}>
      <FormControl isRequired={isRequired}>
        <FormLabel fontSize="xs" fontWeight="bold">Department</FormLabel>
        <DepartmentSelect size={size} value={value.department} onChange={pickDepartment} />
      </FormControl>

      <FormControl isRequired={isRequired}>
        <FormLabel fontSize="xs" fontWeight="bold">Position</FormLabel>
        <Select
          size={size}
          placeholder={org.loaded ? "Select position" : "Loading positions…"}
          value={positionValue}
          onChange={(e) => pickPosition(e.target.value)}
        >
          {(hasOldPosition || inactive) && <option value={value.positionId}>{position?.name || "Previous position"} (no longer in use)</option>}
          {value.department
            ? inDepartment.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)
            : groups.map(({ dept, items }) => (
              <optgroup key={dept._id} label={dept.label}>
                {items.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
              </optgroup>
            ))}
          <option value={NONE}>No position — general employee</option>
        </Select>
        <FormHelperText fontSize="11px">
          {position ? (
            <HStack spacing={2} flexWrap="wrap">
              <Text as="span">Access: <b>{org.roleLabel(position.accessRole)}</b></Text>
              <Badge fontSize="9px" colorScheme="purple">{org.levelLabel(position.level)}</Badge>
              {position.unique && <Badge fontSize="9px" colorScheme="orange">One person only</Badge>}
            </HStack>
          ) : value.role && value.role !== "employee" ? (
            <Text as="span">
              Current access: <b>{org.roleLabel(value.role)}</b>. Choose a position to keep it in step.
            </Text>
          ) : value.department && org.loaded && !inDepartment.length ? (
            <Text as="span">No positions in {value.department} yet. HR can add them on the Departments page.</Text>
          ) : (
            <Text as="span">The position decides which dashboard this person gets.</Text>
          )}
        </FormHelperText>
      </FormControl>
    </SimpleGrid>
  );
}

import { useEffect, useMemo, useState } from "react";
import {
  Alert, AlertIcon, Badge, Box, Button, Checkbox, Collapse, Flex, FormControl, FormHelperText, FormLabel,
  Grid, Heading, HStack, IconButton, Input, Menu, MenuButton, MenuItem, MenuList, Modal, ModalBody,
  ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalOverlay, Select, Spinner, Table, Tbody, Td,
  Text, Textarea, Th, Thead, Tooltip, Tr, VStack, useColorModeValue, useToast,
} from "@chakra-ui/react";
import {
  FiArchive, FiChevronDown, FiChevronRight, FiCornerDownRight, FiEdit2, FiGitMerge, FiLayers, FiMoreVertical,
  FiPlus, FiRotateCcw, FiUsers,
} from "react-icons/fi";
import axiosInstance from "../services/axiosInstance";
import useOrganization from "../hooks/useOrganization";

const errorText = (error) => error?.response?.data?.message || error?.message || "Something went wrong";

// Departments and the positions inside them. HR adds, renames, nests, merges and archives here.
export default function DepartmentsPage() {
  const org = useOrganization();
  const toast = useToast();
  const cardBg = useColorModeValue("white", "gray.800");
  const border = useColorModeValue("gray.200", "gray.700");
  const selectedBg = useColorModeValue("teal.50", "rgba(49, 151, 149, 0.15)");
  const muted = useColorModeValue("gray.500", "gray.400");

  const [selectedId, setSelectedId] = useState(null);
  const [deptModal, setDeptModal] = useState(null); // { mode: 'create'|'edit'|'move', dept?, parent? }
  const [mergeFrom, setMergeFrom] = useState(null);
  const [positionModal, setPositionModal] = useState(null); // { position?, department }
  const [showClosed, setShowClosed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selectedId && org.tree.length) setSelectedId(String(org.tree[0]._id));
  }, [org.tree, selectedId]);

  const selected = org.tree.find((d) => String(d._id) === selectedId) || null;
  const closed = org.departments.filter((d) => d.status !== "active");
  const teams = selected ? org.tree.filter((d) => String(d.parent) === String(selected._id)) : [];
  const positions = selected ? org.positions.filter((p) => String(p.department) === String(selected._id)) : [];
  const activePositions = positions.filter((p) => p.status === "active");
  const archivedPositions = positions.filter((p) => p.status !== "active");

  // Members of a department including everyone in its teams.
  const totalMembers = (dept) => {
    const own = dept.members?.active || 0;
    return own + org.tree.filter((d) => String(d.parent) === String(dept._id)).reduce((sum, child) => sum + totalMembers(child), 0);
  };

  const run = async (work, success) => {
    setBusy(true);
    try {
      const result = await work();
      await org.refresh();
      if (success) toast({ title: typeof success === "function" ? success(result) : success, status: "success", duration: 3500, isClosable: true });
      return true;
    } catch (error) {
      toast({ title: "Not saved", description: errorText(error), status: "error", duration: 6000, isClosable: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const archive = (dept) => window.confirm(`Archive ${dept.name}? It must have no active people or teams.`) && run(
    () => axiosInstance.post(`/organization/departments/${dept._id}/archive`),
    `${dept.name} archived`,
  ).then((ok) => ok && setSelectedId(null));

  const restore = (dept) => run(() => axiosInstance.post(`/organization/departments/${dept._id}/restore`), `${dept.name} restored`);

  const setPositionStatus = (position, status) => run(
    () => axiosInstance.patch(`/organization/positions/${position._id}`, { status }),
    status === "archived" ? `${position.name} archived` : `${position.name} restored`,
  );

  if (!org.loaded) {
    return (
      <Flex justify="center" align="center" minH="50vh" direction="column" gap={3}>
        {org.error ? <Alert status="error" maxW="md"><AlertIcon />{org.error}</Alert> : <Spinner color="teal.500" />}
      </Flex>
    );
  }

  return (
    <Box p={{ base: 3, md: 6 }} maxW="1400px" mx="auto">
      <Flex justify="space-between" align={{ base: "start", md: "center" }} direction={{ base: "column", md: "row" }} gap={3} mb={5}>
        <Box>
          <Heading size="lg">Departments & Positions</Heading>
          <Text color={muted} fontSize="sm" mt={1}>
            The official list used by every employee form. A position decides a person&apos;s job title and the dashboard they get.
          </Text>
        </Box>
        <Button leftIcon={<FiPlus />} colorScheme="teal" onClick={() => setDeptModal({ mode: "create" })}>
          New department
        </Button>
      </Flex>

      <Grid templateColumns={{ base: "1fr", lg: "340px 1fr" }} gap={5} alignItems="start">
        {/* Department tree */}
        <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="xl" overflow="hidden">
          <Text px={4} pt={4} pb={2} fontSize="xs" fontWeight="700" color={muted} textTransform="uppercase">
            {org.tree.length} active departments & teams
          </Text>
          <VStack align="stretch" spacing={0} pb={2}>
            {org.tree.map((dept) => {
              const isSelected = String(dept._id) === selectedId;
              return (
                <Flex
                  key={dept._id}
                  as="button"
                  type="button"
                  textAlign="left"
                  align="center"
                  gap={2}
                  px={4}
                  py={2.5}
                  pl={4 + dept.depth * 5}
                  bg={isSelected ? selectedBg : "transparent"}
                  borderLeft="3px solid"
                  borderLeftColor={isSelected ? "teal.400" : "transparent"}
                  _hover={{ bg: selectedBg }}
                  onClick={() => setSelectedId(String(dept._id))}
                >
                  {dept.depth > 0 && <FiCornerDownRight color="gray" />}
                  <Box flex="1" minW={0}>
                    <Text fontWeight={dept.depth ? "500" : "700"} fontSize="sm" noOfLines={1}>{dept.name}</Text>
                    <Text fontSize="11px" color={muted}>{org.workTypeLabel(dept.workType)}</Text>
                  </Box>
                  <Tooltip label="Active people, including teams inside it">
                    <Badge colorScheme="gray" fontSize="10px"><HStack spacing={1}><FiUsers /><span>{totalMembers(dept)}</span></HStack></Badge>
                  </Tooltip>
                </Flex>
              );
            })}
          </VStack>

          {closed.length > 0 && (
            <Box borderTopWidth="1px" borderColor={border}>
              <Button variant="ghost" size="sm" w="full" justifyContent="start" leftIcon={showClosed ? <FiChevronDown /> : <FiChevronRight />} onClick={() => setShowClosed((v) => !v)}>
                Merged & archived ({closed.length})
              </Button>
              <Collapse in={showClosed}>
                <VStack align="stretch" spacing={1} px={4} pb={3}>
                  {closed.map((dept) => (
                    <Flex key={dept._id} align="center" justify="space-between" fontSize="sm">
                      <Box>
                        <Text color={muted}>{dept.name}</Text>
                        <Text fontSize="11px" color={muted}>
                          {dept.status === "merged" ? `Merged into ${org.departmentById(dept.mergedInto)?.name || "another department"}` : "Archived"}
                        </Text>
                      </Box>
                      <Tooltip label="Make it active again (people are not moved back)">
                        <IconButton aria-label="Restore" size="xs" variant="ghost" icon={<FiRotateCcw />} isDisabled={busy} onClick={() => restore(dept)} />
                      </Tooltip>
                    </Flex>
                  ))}
                </VStack>
              </Collapse>
            </Box>
          )}
        </Box>

        {/* Selected department */}
        {selected ? (
          <VStack align="stretch" spacing={5}>
            <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="xl" p={5}>
              <Flex justify="space-between" align="start" gap={3} wrap="wrap">
                <Box>
                  {selected.path.length > 1 && <Text fontSize="xs" color={muted}>{selected.path.slice(0, -1).join(" › ")} ›</Text>}
                  <Heading size="md">{selected.name}</Heading>
                  <HStack mt={2} spacing={2} wrap="wrap">
                    <Badge colorScheme="teal">{org.workTypeLabel(selected.workType)}</Badge>
                    <Badge>{selected.members?.active || 0} active here</Badge>
                    {teams.length > 0 && <Badge colorScheme="purple">{teams.length} {teams.length === 1 ? "team" : "teams"} inside</Badge>}
                  </HStack>
                  {selected.description && <Text mt={3} fontSize="sm" color={muted}>{selected.description}</Text>}
                </Box>
                <HStack>
                  <Button size="sm" leftIcon={<FiLayers />} variant="outline" onClick={() => setDeptModal({ mode: "create", parent: selected })}>
                    Add team
                  </Button>
                  <Menu>
                    <MenuButton as={Button} size="sm" rightIcon={<FiMoreVertical />} variant="outline">Manage</MenuButton>
                    <MenuList fontSize="sm">
                      <MenuItem icon={<FiEdit2 />} onClick={() => setDeptModal({ mode: "edit", dept: selected })}>Rename / edit</MenuItem>
                      <MenuItem icon={<FiCornerDownRight />} onClick={() => setDeptModal({ mode: "move", dept: selected })}>Move under another department</MenuItem>
                      <MenuItem icon={<FiGitMerge />} onClick={() => setMergeFrom(selected)}>Merge into another department</MenuItem>
                      <MenuItem icon={<FiArchive />} color="red.500" onClick={() => archive(selected)}>Archive</MenuItem>
                    </MenuList>
                  </Menu>
                </HStack>
              </Flex>
            </Box>

            <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="xl" overflow="hidden">
              <Flex justify="space-between" align="center" p={4}>
                <Box>
                  <Heading size="sm">Positions in {selected.name}</Heading>
                  <Text fontSize="xs" color={muted}>These appear in the Position dropdown when someone is placed in {selected.name}.</Text>
                </Box>
                <Button size="sm" colorScheme="teal" leftIcon={<FiPlus />} onClick={() => setPositionModal({ department: selected })}>
                  Add position
                </Button>
              </Flex>
              {activePositions.length ? (
                <Box overflowX="auto">
                  <Table size="sm">
                    <Thead>
                      <Tr>
                        <Th>Position</Th>
                        <Th>Level</Th>
                        <Th>Access (dashboard)</Th>
                        <Th isNumeric>People</Th>
                        <Th />
                      </Tr>
                    </Thead>
                    <Tbody>
                      {activePositions.map((position) => (
                        <Tr key={position._id}>
                          <Td>
                            <Text fontWeight="600">{position.name}</Text>
                            {position.unique && <Badge colorScheme="orange" fontSize="9px">One person only</Badge>}
                          </Td>
                          <Td><Badge colorScheme="purple" fontSize="10px">{org.levelLabel(position.level)}</Badge></Td>
                          <Td fontSize="xs">{org.roleLabel(position.accessRole)}</Td>
                          <Td isNumeric>{position.holders?.active || 0}</Td>
                          <Td textAlign="right">
                            <HStack justify="end" spacing={1}>
                              <IconButton aria-label="Edit position" size="xs" variant="ghost" icon={<FiEdit2 />} onClick={() => setPositionModal({ position, department: selected })} />
                              <Tooltip label={position.holders?.active ? "Give its people another position first" : "Archive"}>
                                <IconButton aria-label="Archive position" size="xs" variant="ghost" icon={<FiArchive />} isDisabled={busy || position.holders?.active > 0} onClick={() => setPositionStatus(position, "archived")} />
                              </Tooltip>
                            </HStack>
                          </Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </Box>
              ) : (
                <Text px={4} pb={4} fontSize="sm" color={muted}>No positions yet. Add the first one, for example &quot;{selected.name} Officer&quot;.</Text>
              )}
              {archivedPositions.length > 0 && (
                <Box px={4} py={3} borderTopWidth="1px" borderColor={border}>
                  <Text fontSize="xs" color={muted} mb={1}>Archived positions</Text>
                  <HStack wrap="wrap" spacing={2}>
                    {archivedPositions.map((position) => (
                      <Button key={position._id} size="xs" variant="outline" leftIcon={<FiRotateCcw />} isDisabled={busy} onClick={() => setPositionStatus(position, "active")}>
                        {position.name}
                      </Button>
                    ))}
                  </HStack>
                </Box>
              )}
            </Box>

            {teams.length > 0 && (
              <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="xl" p={4}>
                <Heading size="sm" mb={3}>Teams inside {selected.name}</Heading>
                <VStack align="stretch" spacing={2}>
                  {teams.map((team) => (
                    <Flex key={team._id} justify="space-between" align="center" as="button" type="button" textAlign="left" onClick={() => setSelectedId(String(team._id))}>
                      <Box>
                        <Text fontWeight="600" fontSize="sm">{team.name}</Text>
                        <Text fontSize="11px" color={muted}>{org.workTypeLabel(team.workType)}</Text>
                      </Box>
                      <Badge><HStack spacing={1}><FiUsers /><span>{totalMembers(team)}</span></HStack></Badge>
                    </Flex>
                  ))}
                </VStack>
              </Box>
            )}
          </VStack>
        ) : (
          <Box bg={cardBg} borderWidth="1px" borderColor={border} borderRadius="xl" p={8} textAlign="center" color={muted}>
            Choose a department on the left.
          </Box>
        )}
      </Grid>

      {deptModal && (
        <DepartmentModal
          {...deptModal}
          org={org}
          busy={busy}
          onClose={() => setDeptModal(null)}
          onSave={async (body) => {
            const editing = deptModal.mode !== "create";
            const ok = await run(
              () => (editing
                ? axiosInstance.patch(`/organization/departments/${deptModal.dept._id}`, body)
                : axiosInstance.post("/organization/departments", body)),
              (res) => {
                const moved = res?.data?.data?.usersUpdated;
                if (!editing) return `${body.name} created`;
                return moved ? `Saved. ${moved} ${moved === 1 ? "person was" : "people were"} updated.` : "Saved";
              },
            );
            if (ok) setDeptModal(null);
          }}
        />
      )}

      {mergeFrom && (
        <MergeModal
          source={mergeFrom}
          org={org}
          busy={busy}
          onClose={() => setMergeFrom(null)}
          onMerge={async (into) => {
            const target = org.departmentById(into);
            const ok = await run(
              () => axiosInstance.post(`/organization/departments/${mergeFrom._id}/merge`, { into }),
              (res) => `${mergeFrom.name} merged into ${target?.name}. ${res?.data?.data?.usersMoved || 0} people moved.`,
            );
            if (ok) {
              setMergeFrom(null);
              setSelectedId(String(into));
            }
          }}
        />
      )}

      {positionModal && (
        <PositionModal
          {...positionModal}
          org={org}
          busy={busy}
          onClose={() => setPositionModal(null)}
          onSave={async (body) => {
            const editing = Boolean(positionModal.position);
            const ok = await run(
              () => (editing
                ? axiosInstance.patch(`/organization/positions/${positionModal.position._id}`, body)
                : axiosInstance.post("/organization/positions", body)),
              (res) => {
                const moved = res?.data?.data?.usersUpdated;
                if (!editing) return `${body.name} added`;
                return moved ? `Saved. ${moved} ${moved === 1 ? "person's" : "people's"} access and title updated.` : "Saved";
              },
            );
            if (ok) setPositionModal(null);
          }}
        />
      )}
    </Box>
  );
}

// Departments a department may sit under: any active one except itself and its own teams.
const parentChoices = (org, dept) => {
  if (!dept) return org.tree;
  const blocked = new Set([String(dept._id)]);
  let grew = true;
  while (grew) {
    grew = false;
    org.tree.forEach((d) => {
      if (d.parent && blocked.has(String(d.parent)) && !blocked.has(String(d._id))) {
        blocked.add(String(d._id));
        grew = true;
      }
    });
  }
  return org.tree.filter((d) => !blocked.has(String(d._id)));
};

const indent = (dept) => `${"\u00A0\u00A0\u00A0".repeat(dept.depth)}${dept.depth ? "↳ " : ""}${dept.name}`;

function DepartmentModal({ mode, dept, parent, org, busy, onClose, onSave }) {
  const [form, setForm] = useState({
    name: dept?.name || "",
    parent: dept ? (dept.parent ? String(dept.parent) : "") : parent ? String(parent._id) : "",
    workType: dept?.workType || (parent ? "sales" : "other"),
    description: dept?.description || "",
  });
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const title = mode === "move" ? `Move ${dept.name}` : mode === "edit" ? `Edit ${dept.name}` : parent ? `New team in ${parent.name}` : "New department";
  const renamed = mode === "edit" && form.name.trim() && form.name.trim() !== dept.name;

  const submit = () => {
    if (mode === "move") return onSave({ parent: form.parent || null });
    if (!form.name.trim()) return undefined;
    return onSave({ name: form.name.trim(), parent: form.parent || null, workType: form.workType, description: form.description });
  };

  return (
    <Modal isOpen onClose={onClose} size="lg">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>{title}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack spacing={4}>
            {mode !== "move" && (
              <FormControl isRequired>
                <FormLabel>Name</FormLabel>
                <Input value={form.name} onChange={set("name")} placeholder={parent ? `e.g. ${parent.name} Sales` : "e.g. Logistics"} autoFocus />
                {renamed && dept.members?.total > 0 && (
                  <FormHelperText>{dept.members.total} employee records will be updated to the new name.</FormHelperText>
                )}
              </FormControl>
            )}
            <FormControl>
              <FormLabel>Sits under</FormLabel>
              <Select value={form.parent} onChange={set("parent")}>
                <option value="">Nothing — it is a main department</option>
                {parentChoices(org, dept).map((d) => <option key={d._id} value={String(d._id)}>{indent(d)}</option>)}
              </Select>
              <FormHelperText>
                A team inside a department, for example Enisra › Enisra Sales. People stay in the team; the department&apos;s totals include them.
              </FormHelperText>
            </FormControl>
            {mode !== "move" && (
              <>
                <FormControl>
                  <FormLabel>Kind of work</FormLabel>
                  <Select value={form.workType} onChange={set("workType")}>
                    {org.workTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </Select>
                  <FormHelperText>Lets the company see, for example, every sales team across all departments together.</FormHelperText>
                </FormControl>
                <FormControl>
                  <FormLabel>Description</FormLabel>
                  <Textarea value={form.description} onChange={set("description")} rows={2} />
                </FormControl>
              </>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" mr={3} onClick={onClose}>Cancel</Button>
          <Button colorScheme="teal" onClick={submit} isLoading={busy} isDisabled={mode !== "move" && !form.name.trim()}>Save</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

function MergeModal({ source, org, busy, onClose, onMerge }) {
  const [into, setInto] = useState("");
  const choices = parentChoices(org, source);
  const target = into ? org.departmentById(into) : null;
  const positions = org.positions.filter((p) => String(p.department) === String(source._id) && p.status === "active");
  const teams = org.tree.filter((d) => String(d.parent) === String(source._id));

  return (
    <Modal isOpen onClose={onClose} size="lg">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Merge {source.name}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack align="stretch" spacing={4}>
            <FormControl isRequired>
              <FormLabel>Merge into</FormLabel>
              <Select placeholder="Choose a department" value={into} onChange={(e) => setInto(e.target.value)}>
                {choices.map((d) => <option key={d._id} value={String(d._id)}>{indent(d)}</option>)}
              </Select>
            </FormControl>
            <Alert status="warning" borderRadius="md" fontSize="sm" alignItems="start">
              <AlertIcon />
              <Box>
                <Text fontWeight="700" mb={1}>What happens</Text>
                <Text>• {source.members?.total || 0} employee records move to {target?.name || "the chosen department"}.</Text>
                <Text>• {positions.length} positions move with them (a position with the same name joins the existing one).</Text>
                {teams.length > 0 && <Text>• {teams.length} teams inside it move under {target?.name || "it"}.</Text>}
                <Text>• {source.name} is closed and kept in history.</Text>
                <Text mt={2}>To keep {source.name} as its own team instead, use &quot;Move under another department&quot;.</Text>
              </Box>
            </Alert>
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" mr={3} onClick={onClose}>Cancel</Button>
          <Button colorScheme="orange" leftIcon={<FiGitMerge />} onClick={() => onMerge(into)} isDisabled={!into} isLoading={busy}>
            Merge
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

function PositionModal({ position, department, org, busy, onClose, onSave }) {
  const [form, setForm] = useState({
    name: position?.name || "",
    department: String(position?.department || department._id),
    level: position?.level || "officer",
    accessRole: position?.accessRole || "",
    unique: Boolean(position?.unique),
    description: position?.description || "",
  });
  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const access = useMemo(() => org.accessRoles.find((r) => r.value === form.accessRole), [org.accessRoles, form.accessRole]);
  const holders = position?.holders?.total || 0;
  const valid = form.name.trim() && form.accessRole;

  return (
    <Modal isOpen onClose={onClose} size="lg">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>{position ? `Edit ${position.name}` : `New position in ${department.name}`}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack spacing={4}>
            <FormControl isRequired>
              <FormLabel>Position name</FormLabel>
              <Input value={form.name} onChange={set("name")} placeholder="e.g. Ecommerce Sales Officer" autoFocus />
            </FormControl>
            <Grid templateColumns="1fr 1fr" gap={4} w="full">
              <FormControl>
                <FormLabel>Department</FormLabel>
                <Select value={form.department} onChange={set("department")}>
                  {org.tree.map((d) => <option key={d._id} value={String(d._id)}>{indent(d)}</option>)}
                </Select>
              </FormControl>
              <FormControl>
                <FormLabel>Level</FormLabel>
                <Select value={form.level} onChange={set("level")}>
                  {org.levels.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </Select>
              </FormControl>
            </Grid>
            <FormControl isRequired>
              <FormLabel>Access (which dashboard they get)</FormLabel>
              <Select placeholder="Choose access" value={form.accessRole} onChange={set("accessRole")}>
                {org.accessRoles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </Select>
              {access && <FormHelperText>{access.description}</FormHelperText>}
            </FormControl>
            <FormControl>
              <Checkbox isChecked={form.unique} onChange={(e) => setForm((f) => ({ ...f, unique: e.target.checked }))}>
                Only one person can hold this position (CEO, COO, CTO)
              </Checkbox>
            </FormControl>
            <FormControl>
              <FormLabel>Description</FormLabel>
              <Textarea value={form.description} onChange={set("description")} rows={2} />
            </FormControl>
            {position && holders > 0 && (
              <Alert status="info" borderRadius="md" fontSize="sm">
                <AlertIcon />
                {holders} {holders === 1 ? "person holds" : "people hold"} this position. Their job title, access and department follow your changes.
              </Alert>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" mr={3} onClick={onClose}>Cancel</Button>
          <Button colorScheme="teal" isDisabled={!valid} isLoading={busy} onClick={() => onSave({ ...form, name: form.name.trim() })}>
            Save
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

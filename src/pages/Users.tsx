import PageHeader from "../components/ui/PageHeader";
import PageContainer from "../components/ui/PageContainer";
import Panel from "../components/ui/Panel";
import UserSearchControls from "../components/UserSearchControls";
import UsersTable from "../components/UserTable/UsersTable";
import { UserDataInterface, UserSearchBroadResponse } from "../interfaces/UserDataInterface";
import { searchUsersBroad } from "../api/usersAPI";
import { useCallback, useEffect, useRef, useState } from "react";
import Button from "../components/ui/Button";
import LoadingSpinner from "../components/LoadingSpinner/LoadingSpinner";
import { fetchAdminOrganizations, AdminOrganization } from "../api/organizationsAPI";

const UsersPage = () => {
  const [users, setUsers] = useState<UserDataInterface[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(50);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [organizationId, setOrganizationId] = useState<number | null>(null);
  const [organizations, setOrganizations] = useState<AdminOrganization[]>([]);
  const [sortBy, setSortBy] = useState<string | null>('first_name');
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('ASC');
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState<boolean>(false);

  const [refreshVersion, setRefreshVersion] = useState(0);
  const [requestError, setRequestError] = useState(false);
  const [hasLoadedUsers, setHasLoadedUsers] = useState(false);
  const requestGeneration = useRef(0);
  const fetchAllUsers = useCallback(() => setRefreshVersion(version => version + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    const generation = ++requestGeneration.current;
    const isLatest = () => generation === requestGeneration.current && !controller.signal.aborted;
    setLoading(true);

    const loadUsers = async () => {
      try {
        const fetchedUsers: UserSearchBroadResponse = await searchUsersBroad(
          searchQuery,
          Number(currentPage),
          Number(rowsPerPage),
          sortBy,
          sortOrder,
          organizationId,
          controller.signal
        );

        if (!isLatest()) return;
        setUsers(fetchedUsers.users || []);
        setTotalPages(fetchedUsers.pageCount || 0);
        setHasLoadedUsers(true);
        setRequestError(false);
      } catch {
        if (isLatest()) setRequestError(true);
      } finally {
        if (isLatest()) setLoading(false);
      }
    };
    void loadUsers();
    return () => {
      // Invalidate even if abort arrives after the response has completed.
      ++requestGeneration.current;
      controller.abort();
    };
  }, [
    searchQuery,
    currentPage,
    rowsPerPage,
    sortBy,
    sortOrder,
    organizationId,
    refreshVersion,
  ]);

  useEffect(() => {
    const loadOrganizations = async () => {
      try {
        const response = await fetchAdminOrganizations();
        setOrganizations(response.organizations || []);
      } catch (error) {
        console.error("Error fetching organizations:", error);
      }
    };

    loadOrganizations();
  }, []);

  
  return (
  
    <>

      {loading && <LoadingSpinner />}
      {/* <DashboardHeader /> */}
      <PageContainer>

        <Panel>

          <PageHeader
            title="Registered Users"
            subtitle="Manage users, roles, CME progress, and account activity."
          />
        <UserSearchControls
          currentPage={currentPage}
          rowsPerPage={rowsPerPage}
          setCurrentPage={setCurrentPage}
          setRowsPerPage={setRowsPerPage}
          totalPages={totalPages}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onSearch={fetchAllUsers}
          organizationId={organizationId}
          setOrganizationId={setOrganizationId}
          organizations={organizations}
        />
        {requestError && (
          <div role="alert" style={{ margin: "16px 0", padding: "12px 16px", background: "#FEF2F2", color: "#991B1B", border: "1px solid #FECACA", borderRadius: "8px" }}>
            <p>{hasLoadedUsers
              ? "Unable to refresh users. Displayed results may be outdated."
              : "Unable to load users. Please try again."}</p>
            <Button onClick={fetchAllUsers} disabled={loading}>Retry</Button>
          </div>
        )}
        <UsersTable
          users={users}
          sortBy={sortBy}
          sortOrder={sortOrder}
          setSortBy={setSortBy}
          setSortOrder={setSortOrder}
          setCurrentPage={setCurrentPage}
          fetchAllUsers={fetchAllUsers}
          isDeleteConfirmOpen={isDeleteConfirmOpen}
          setIsDeleteConfirmOpen={setIsDeleteConfirmOpen}
        />
        </Panel>
      </PageContainer>
    </>
  );
}
export default UsersPage;

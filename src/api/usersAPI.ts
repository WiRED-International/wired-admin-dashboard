//fetch users from /users
import { UserDataInterface, UserSearchBroadResponse } from "../interfaces/UserDataInterface";
import Auth from "../utils/auth";
import { apiPrefix } from "../utils/globalVariables";

// Fetch users from /users endpoint
export const fetchUsers = async (queries?: string): Promise<UserDataInterface[]> => {
    try {
        const fetchURL = queries ? `${apiPrefix}users?${queries}` : `${apiPrefix}users`;

        const response = await fetch(fetchURL, {
            headers: {
                Authorization: `Bearer ${Auth.getToken()}`,
            }
        });

        // Check if response is JSON, if not, throw a user-readable error
        const contentType = response.headers.get("content-type");
        if (!contentType || !contentType.includes("application/json") || !response.ok) {
            throw new Error("Failed to fetch users");
        }

        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.message || 'Failed to fetch users');
        }

        return data;
    } catch (err) {
        console.error('Error from fetchUsers: ', err);
        throw err;
    }
}

//search users by first name, last name, email, using one search query
export const searchUsers = async (searchQuery: string): Promise<UserDataInterface[]> => {
    const query = encodeURIComponent(searchQuery);
    const url = `/api/admin/users/search?first_name=${query}&last_name=${query}&email=${query}`;

    try {
        const response = await fetch(url, {
            headers: {
                Authorization: `Bearer ${Auth.getToken()}`,
            }
        });

        if (!response.ok) {
            throw new Error('Failed to search users');
        }

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('Error searching users:', error);
        throw error;
    }
}

//search users by first name, last name, email, using one broad search query
export const searchUsersBroad = async (
    searchQuery: string,
    page: number,
    rowsPerPage: number,
    sortBy: string | null = null,
    sortOrder: 'ASC' | 'DESC' = 'ASC',
    organizationId: number | null = null,
    signal?: AbortSignal
): Promise<UserSearchBroadResponse> => {
    if(!searchQuery) {
        searchQuery = '';
    }
    if (typeof page !== "number") {
      page = 1; // Default to first page
    }

    if (typeof rowsPerPage !== "number") {
      rowsPerPage = 10; // Default to 10 rows per page
    }
    
    if (page < 1) page = 1; // Ensure page is at least 1
    if (rowsPerPage < 1) rowsPerPage = 10; // Default

    const query = encodeURIComponent(searchQuery);
    const sortQuery = sortBy ? `&sortBy=${encodeURIComponent(sortBy)}&sortOrder=${sortOrder}` : '';
    const organizationQuery = organizationId
        ? `&organizationId=${organizationId}`
        : '';
    // const sortQuery = ''
    const url = `${apiPrefix}/users/search/broad?query=${query}&pageNumber=${page}&rowsPerPage=${rowsPerPage}${sortQuery}${organizationQuery}&_=${Date.now()}`;

    try {
        const response = await fetch(url, {
            signal,
            headers: {
                Authorization: `Bearer ${Auth.getToken()}`,
            }
        });

        if (!response.ok) {
            throw new Error('Failed to search users');
        }

        const data = await response.json();
        return data;
    } catch (error) {
        if (!signal?.aborted) console.error('Error searching users:', error);
        throw error;
    }
}

//fetch user by ID
export const fetchUserById = async (userId: number): Promise<UserDataInterface> => {
    try {
        const response = await fetch(`${apiPrefix}/users/${userId}`, {
            headers: {
                Authorization: `Bearer ${Auth.getToken()}`,
            }
        });

        if (!response.ok) {
            throw new Error('Failed to fetch user by ID');
        }

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('Error fetching user by ID:', error);
        throw error;
    }
}

//update user by ID
export const updateUserById = async (userId: number, updatedData: Partial<UserDataInterface>): Promise<{message: string, user: UserDataInterface}> => {
    try {
        const response = await fetch(`${apiPrefix}/users/${userId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${Auth.getToken()}`,
            },
            body: JSON.stringify(updatedData),
        });

        const data = await response.json().catch(() => null);

        if (!response.ok) {
            const details = data?.errors && typeof data.errors === 'object'
                ? Object.values(data.errors).filter((value): value is string => typeof value === 'string')
                : [];
            throw new Error([...new Set([data?.message, ...details].filter(Boolean))].join(' ') || 'Failed to update user');
        }

        return data;
    } catch (error) {
        console.error('Error updating user:', error);
        throw error;
    }
}

export const deleteUserById = async (userId: number): Promise<{message: string}> => {
    try {
        const response = await fetch(`${apiPrefix}users/${userId}`, {
            method: 'DELETE',
            headers: {
                Authorization: `Bearer ${Auth.getToken()}`,
            },
        });

        if (!response.ok) {
            throw new Error('Failed to delete user');
        }

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('Error deleting user:', error);
        throw error;
    }
}

export const getLearningProgress = async (userId: number) => {
    try {
        const response = await fetch(
            `${apiPrefix}/users/${userId}/learning-progress`,
            {
                headers: {
                    Authorization: `Bearer ${Auth.getToken()}`,
                },
            }
        );

        if (!response.ok) {
            throw new Error("Failed to fetch learning progress");
        }

        const data = await response.json();
        return data;

    } catch (error) {
        console.error("Error fetching learning progress:", error);
        throw error;
    }
};

export interface AdminUser {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
}

export const fetchAdminUsers = async (): Promise<AdminUser[]> => {
  const response = await fetch(
    `${apiPrefix}/api/users/search?roleId=2`,
    {
      headers: {
        Authorization: `Bearer ${Auth.getToken()}`,
      },
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.message || "Failed to fetch admin users."
    );
  }

  return data;
};

import { useState, useEffect, useContext, useCallback, useRef } from 'react';
import { apiClient, Contact, CreateContactRequest, ImportContactsRequest } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';

import { AuthContext } from '@/contexts/AuthContext';

type ContactQuery = {
  search?: string;
  is_active?: boolean;
  tags?: string[];
  page?: number;
  page_size?: number;
};

/**
 * @param options.auto Load the first page on mount (default). Pass false when the caller decides
 *   what to load itself, so the default page is not requested as well.
 */
export const useContacts = ({ auto = true }: { auto?: boolean } = {}) => {
  const [contacts, setContacts] = useState<Contact[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [hasPreviousPage, setHasPreviousPage] = useState(false);

  const [pageSize, setPageSizeState] = useState(20);
  // fetchContacts and the page callbacks are memoized with narrow deps, so they
  // read the current size from a ref instead of a stale closure.
  const pageSizeRef = useRef(20);
  // What the list currently shows. A refresh or a page change repeats it, so the search text and tag
  // are kept; only a call that passes its own params replaces it.
  const queryRef = useRef<ContactQuery>({ page: 1 });
  // Only the newest request may update the list: a slow answer to an earlier search must not overwrite it.
  const requestSeq = useRef(0);
  const { toast } = useToast();


  // Safe access to auth context
  const authContext = useContext(AuthContext);
  const isAuthenticated = authContext?.isAuthenticated || false;

  const fetchContacts = useCallback(async (params?: ContactQuery) => {
    if (!isAuthenticated) {
      setIsLoading(false);
      setContacts([]);
      setTotalCount(0);
      return;
    }

    const query: ContactQuery = params ? { ...params, page: params.page || 1 } : queryRef.current;
    queryRef.current = query;
    const seq = ++requestSeq.current;

    try {
      setIsLoading(true);
      setError(null);

      const response = await apiClient.getContacts({
        ...query,
        page_size: query.page_size || pageSizeRef.current
      });
      if (seq !== requestSeq.current) return;

      // Deleting everything on the last page leaves that page empty (the server answers 404): show the first one.
      if (response.status === 404 && (query.page || 1) > 1) return await fetchContacts({ ...query, page: 1 });

      // Handle response
      if (response.success && response.data) {
        let results = response.data.results || [];

        // The API should already return only the current user's contacts
        // No additional filtering needed as the backend handles user-specific data

        setContacts(results);
        setTotalCount(response.data.count || results.length);
        setCurrentPage(query.page || 1);
        setHasNextPage(!!response.data.next);
        setHasPreviousPage(!!response.data.previous);
      } else {
        console.error('Failed to fetch contacts:', response.error, 'Status:', response.status);
        if (response.status === 403) {
          setError('You do not have permission to access contacts. Please contact your administrator.');
        } else if (response.status === 401) {
          setError('Session expired. Please log in again.');
        } else {

          setError(response.error || 'Failed to fetch contacts');
        }
        toast({

          title: "Failed to load contacts",
          description: response.error || 'Please try again',
          variant: "destructive"
        });
      }
    } catch (error) {
      if (seq !== requestSeq.current) return;

      console.error('Error fetching contacts:', error);
      setError('Network error while fetching contacts');

      setContacts([]); // Set empty array on error
      setTotalCount(0);
      toast({
        title: "Network error",
        description: "Failed to connect to server",
        variant: "destructive"
      });
    } finally {
      if (seq === requestSeq.current) setIsLoading(false);
    }

  }, [isAuthenticated, authContext?.user?.id, toast]);

  const createContact = async (contactData: CreateContactRequest): Promise<boolean> => {
    try {
      const response = await apiClient.createContact(contactData);

      if (response.success && response.data) {
        // Add the new contact to the list immediately for better UX
        setContacts(prev => [...prev, response.data!]);
        setTotalCount(prev => prev + 1);

        // Refresh data from server to ensure consistency
        await fetchContacts();

        toast({

          title: "Contact created",
          description: `${response.data.name} has been added to your contacts`,
        });

        return true;
      } else {

        // Build a helpful error message from backend validation errors if present
        let detailedError = response.error || "Please check your input and try again";
        if (response.errors && typeof response.errors === 'object') {
          const parts: string[] = [];
          for (const [field, messages] of Object.entries(response.errors)) {
            const joined = Array.isArray(messages) ? messages.join(', ') : String(messages);
            parts.push(`${field}: ${joined}`);
          }
          if (parts.length > 0) {
            detailedError = parts.join(' | ');
          }
        }
        toast({
          title: "Failed to create contact",
          description: detailedError,
          variant: "destructive"
        });
        return false;
      }
    } catch (error) {
      toast({

        title: "Failed to create contact",
        description: "Network error occurred",
        variant: "destructive"
      });

      return false;
    }
  };

  const updateContact = async (contactId: string, contactData: Partial<CreateContactRequest>): Promise<boolean> => {
    try {
      const response = await apiClient.updateContact(contactId, contactData);

      if (response.success && response.data) {
        // Update the contact in the list immediately for better UX
        setContacts(prev => prev.map(c => c.id === contactId ? response.data! : c));

        // Refresh data from server to ensure consistency
        await fetchContacts();

        toast({

          title: "Contact updated",
          description: "Contact information has been saved",
        });

        return true;
      } else {

        toast({
          title: "Failed to update contact",
          description: response.error || 'Please try again',
          variant: "destructive"
        });
        return false;
      }
    } catch (error) {
      toast({

        title: "Failed to update contact",
        description: "Network error occurred",
        variant: "destructive"
      });

      return false;
    }
  };

  const deleteContact = async (contactId: string): Promise<boolean> => {
    const response = await apiClient.deleteContact(contactId);

    // 404: someone else already removed it, which is the result the person asked for.
    if (!response.success && response.status !== 404) {
      toast({
        title: "Contact not deleted",
        description: response.error || "Check your connection and try again.",
        variant: "destructive"
      });
      return false;
    }

    setContacts(prev => prev.filter(c => c.id !== contactId));
    setTotalCount(prev => Math.max(0, prev - 1));
    await fetchContacts();
    return true;
  };

  const bulkImportContacts = async (data: {
    import_type: 'csv' | 'excel' | 'phone_contacts';
    csv_data?: string;
    file?: File;
    contacts?: CreateContactRequest[];
    skip_duplicates?: boolean;
    update_existing?: boolean;
  }): Promise<any> => {
    try {
      const response = await apiClient.bulkImportContacts(data);

      if (response.success) {
        await fetchContacts(); // Refresh the contacts list
        toast({

          title: "Contacts imported",
          description: "Your contacts have been successfully imported",
        });

        return response.data || { success: true, imported: 0, updated: 0, skipped: 0, total_processed: 0, errors: [], message: 'Import completed' };
      } else {

        toast({
          title: "Import failed",
          description: response.error || 'Please check your file format and try again',
          variant: "destructive"
        });
        return { success: false, imported: 0, updated: 0, skipped: 0, total_processed: 0, errors: [response.error || 'Import failed'], message: response.error || 'Import failed' };
      }
    } catch (error) {
      toast({

        title: "Import failed",
        description: "Network error occurred",
        variant: "destructive"
      });

      return { success: false, imported: 0, updated: 0, skipped: 0, total_processed: 0, errors: ['Network error'], message: 'Network error occurred' };
    }
  };

  const importContacts = async (contactsData: ImportContactsRequest): Promise<boolean> => {
    try {
      const response = await apiClient.importContacts(contactsData);

      if (response.success && response.data) {
        const { imported_count, failed_count } = response.data;

        await fetchContacts(); // Refresh the contacts list

        toast({

          title: "Contacts imported",
          description: `Successfully imported ${imported_count} contacts. ${failed_count} failed.`,
        });

        return true;
      } else {

        toast({
          title: "Import failed",
          description: response.error || 'Please try again',
          variant: "destructive"
        });
        return false;
      }
    } catch (error) {
      toast({

        title: "Import failed",
        description: "Network error occurred",
        variant: "destructive"
      });

      return false;
    }
  };

  // Bulk operations. The page confirms success and refreshes the list once, after its last batch;
  // these report whether the server accepted the change.
  const bulkEditContacts = async (contactIds: string[], updates: Partial<CreateContactRequest>): Promise<boolean> => {
    const response = await apiClient.bulkEditContacts(contactIds, updates);
    if (!response.success) {
      toast({
        title: "Contacts not updated",
        description: response.error || "Check your connection and try again.",
        variant: "destructive"
      });
      return false;
    }
    return true;
  };

  const bulkDeleteContacts = async (contactIds: string[]): Promise<boolean> =>
    !!(await apiClient.bulkDeleteContacts(contactIds)).success;

  const bulkAddTags = async (contactIds: string[], tags: string[]): Promise<boolean> => {
    const response = await apiClient.bulkAddTags(contactIds, tags);
    if (!response.success) {
      toast({
        title: "Tags not added",
        description: response.error || "Check your connection and try again.",
        variant: "destructive"
      });
      return false;
    }
    return true;
  };

  // Pagination functions
  const goToNextPage = useCallback(() => {
    if (hasNextPage) {
      const nextPage = currentPage + 1;
      fetchContacts({ ...queryRef.current, page: nextPage });
    }
  }, [hasNextPage, currentPage, fetchContacts]);

  const goToPreviousPage = useCallback(() => {
    if (hasPreviousPage) {
      const prevPage = currentPage - 1;
      fetchContacts({ ...queryRef.current, page: prevPage });
    }
  }, [hasPreviousPage, currentPage, fetchContacts]);

  const goToPage = useCallback((page: number) => {
    fetchContacts({ ...queryRef.current, page });
  }, [fetchContacts]);

  // Changing the page size always returns to page 1; callers pass the active
  // search/tag filters so the new size applies to the same result set.
  const changePageSize = useCallback((size: number, filters?: { search?: string; tags?: string[] }) => {
    pageSizeRef.current = size;
    setPageSizeState(size);
    setCurrentPage(1);
    return fetchContacts({ ...filters, page: 1, page_size: size });
  }, [fetchContacts]);

  useEffect(() => {
    if (auto) fetchContacts();
    else setIsLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, auto]);

  const refreshData = async () => {
    await fetchContacts();
  };

  return {
    contacts,
    isLoading,
    error,

    totalCount,
    currentPage,
    hasNextPage,
    hasPreviousPage,

    pageSize,
    changePageSize,
    fetchContacts,

    createContact,
    updateContact,
    deleteContact,
    bulkImportContacts,
    importContacts,
    bulkEditContacts,
    bulkDeleteContacts,
    bulkAddTags,
    refetch: fetchContacts,
    refreshData,
    goToNextPage,
    goToPreviousPage,
    goToPage,
  };

};

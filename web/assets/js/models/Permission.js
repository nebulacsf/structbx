import { Request } from '../core/http.js';

export class Permission{
    async currentUser(){
        return await new Request("/api/general/permissions/current/read").Exec_();
    }
    async readByGroup(id_group){
        return await new Request(`/api/general/permissions/read?id_group=${id_group}`).Exec_();
    }
    async readAvailableEndpoints(id_group){
        return await new Request(`/api/general/permissions/out/read?id_group=${id_group}`).Exec_();
    }
    // One request applies the whole diff of a group: the backend removes the
    // revoked endpoints and grants the added ones in a single batch.
    async sync(id_group, add_list, remove_list){
        const data = new FormData();
        data.append('id_group', id_group);
        data.append('add', (add_list || []).join(','));
        data.append('remove', (remove_list || []).join(','));

        return await new Request("/api/general/permissions/sync", "PUT", data, false).Exec_();
    }
}

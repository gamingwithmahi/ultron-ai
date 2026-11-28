package com.ultron.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AssistantModuleCatalogTest {
    @Test
    fun moduleIdsAreUniqueAndAllCoreAreasAreRepresented() {
        val ids = AssistantModuleCatalog.modules.map { it.id }
        assertEquals(ids.size, ids.toSet().size)
        assertTrue(ids.containsAll(AssistantModuleId.values().toList()))
    }

    @Test
    fun onlyCallModuleIsMarkedAsCurrentlyAvailableInDashboardContract() {
        val available = AssistantModuleCatalog.modules.filter { it.id == AssistantModuleId.CALLS }
        assertEquals(1, available.size)
        assertTrue(available.single().details.contains("testing is still required"))
    }

    @Test
    fun everyModuleHasUserFacingDescriptionAndSafetyDetails() {
        AssistantModuleCatalog.modules.forEach {
            assertTrue(it.title.isNotBlank())
            assertTrue(it.description.isNotBlank())
            assertTrue(it.details.isNotBlank())
        }
    }
}

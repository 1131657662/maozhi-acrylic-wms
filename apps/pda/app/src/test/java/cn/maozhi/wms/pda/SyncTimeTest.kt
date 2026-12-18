package cn.maozhi.wms.pda

import cn.maozhi.wms.pda.scan.ScanText
import cn.maozhi.wms.pda.scan.SyncTime
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.ZoneId

/** P24 离线展示：上次订单/目录同步时间与“本机已记，待联网核验”文案。 */
class SyncTimeTest {
    @Test fun blankOrInvalidSyncTimeShowsNotSynced() {
        assertEquals(ScanText.notSynced, SyncTime.format(null))
        assertEquals(ScanText.notSynced, SyncTime.format(""))
        assertEquals(ScanText.notSynced, SyncTime.format("not-a-time"))
    }

    @Test fun syncTimeRendersLocalTime() {
        val iso = "2026-12-18T02:30:00.000Z"
        assertEquals("2026-12-18 02:30", SyncTime.format(iso, ZoneId.of("UTC")))
        assertEquals("2026-12-18 10:30", SyncTime.format(iso, ZoneId.of("Asia/Shanghai")))
    }

    @Test fun localRecordedCopyDoesNotClaimServerConfirmation() {
        assertEquals("本机已记，待联网核验", ScanText.localRecorded)
        assertEquals(true, ScanText.pendingReview.contains(ScanText.localRecorded))
    }

    @Test fun displayTextHidesTraceSuffix() {
        assertEquals("事实 ID 已使用且正文不同", ScanText.display("事实 ID 已使用且正文不同 · 3f2a9c1b"))
        assertEquals("待核对", ScanText.display("待核对"))
    }
}

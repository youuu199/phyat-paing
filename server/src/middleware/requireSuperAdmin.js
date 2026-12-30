/**
 * Express middleware — restricts route access strictly to `superadmin` sessions.
 *
 * Must run AFTER `requireAdminAuth`.
 */
function requireSuperAdmin(req, res, next) {
  if (req.admin?.role !== 'superadmin') {
    return res.status(403).json({
      error: 'Superadmin access required',
      code: 'SUPERADMIN_REQUIRED',
    });
  }
  next();
}

export default requireSuperAdmin;

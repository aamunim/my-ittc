<?php

namespace App\Support;

use RuntimeException;

/** Google lets nothing be done with a teacher's account until it is connected again. */
class GoogleEnded extends RuntimeException {}

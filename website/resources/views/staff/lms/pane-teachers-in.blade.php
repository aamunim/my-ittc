{{-- Teachers from an Excel file, looked at on a page of its own before they are saved. --}}
<header><div><h2>{{ __('Teachers from Excel') }}</h2><small>{{ __('You see who comes in before it is saved.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.teachers.import') }}" enctype="multipart/form-data">@csrf
    <div class="in">
        <p><a class="btn line small" href="{{ route('staff.lms.teachers.empty') }}"><x-icon name="down"/>{{ __('Get an empty file') }}</a></p>
        <p class="muted">{{ __('A row for each teacher: the name, the name in English, the mobile number, and the subjects with commas between them.') }}</p>
        <label class="fld"><span>{{ __('Excel or CSV file') }}</span><input type="file" name="file" accept=".xlsx,.csv,.txt"></label>
        <label class="fld"><span>{{ __('Or copy the cells from Excel and paste them here') }}</span><textarea name="text" rows="6">{{ old('text') }}</textarea><small>{{ __('With the row of headings.') }}</small></label>
    </div>
    <footer><button class="btn">{{ __('Look at the teachers') }}</button></footer>
</form>
